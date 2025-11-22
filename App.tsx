
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { ControlPanel } from './components/ControlPanel';
import { ImageDisplay } from './components/ImageDisplay';
import { CropView } from './components/CropView';
import { extendImageTo16x9, ai, inpaintImage, getRefinementSuggestions, regenerateWithFidelity, extractObjectFromImage, reimagineObject, getObjectReimaginationSuggestions, removePeopleFromImage, blendObjectIntoScene, generateObjectFromPrompt } from './services/geminiService';
import { compressImage } from './utils/imageUtils';
import type { ImageFile, BoundingBox, ObjectTransform, ObsSceneItem } from './types';
import type { Chat } from '@google/genai';
import { MaskingView } from './components/MaskingView';
import { WebcamCaptureView } from './components/WebcamCaptureView';
import { CompositionView } from './components/CompositionView';
import { ObsControlTray } from './components/ObsControlTray';
import OBSWebSocket from 'obs-websocket-js';
import { removeBackgroundCloudinary } from './services/cloudinaryService';
import { ThreeDViewer } from './components/ThreeDViewer';
import { HandTrackingView } from './components/HandTrackingView';

type ViewMode = 'environment' | 'object' | 'generator';
type LoadingState = 'editing' | 'extending' | 'refining' | 'making_similar' | 'inpainting' | 'extracting' | 'reimagining' | 'removing_background' | 'removing_person' | 'blending' | 'generating_object';

interface HistoryStep {
  image: ImageFile;
}

const obs = new OBSWebSocket();

function App() {
  const [mode, setMode] = useState<ViewMode>('environment');
  const [envOriginalImage, setEnvOriginalImage] = useState<ImageFile | null>(null);
  const [envCleanedImage, setEnvCleanedImage] = useState<ImageFile | null>(null);
  const [objectOriginalImage, setObjectOriginalImage] = useState<ImageFile | null>(null);
  const [styleImage, setStyleImage] = useState<ImageFile | null>(null);
  const [fullScreenshot, setFullScreenshot] = useState<ImageFile | null>(null);
  const [envOriginalImageAspectRatio, setEnvOriginalImageAspectRatio] = useState<number | undefined>(undefined);
  const [objectOriginalImageAspectRatio, setObjectOriginalImageAspectRatio] = useState<number | undefined>(undefined);
  const [editedImageAspectRatio, setEditedImageAspectRatio] = useState<number | undefined>(undefined);
  const [loadingState, setLoadingState] = useState<LoadingState | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isCapturingWebcam, setIsCapturingWebcam] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  const [isMasking, setIsMasking] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [maskImage, setMaskImage] = useState<ImageFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [refinementPrompt, setRefinementPrompt] = useState('');
  const [lastEnvPrompt, setLastEnvPrompt] = useState('');
  const [lastObjectGenPrompt, setLastObjectGenPrompt] = useState('');
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [refinementSuggestions, setRefinementSuggestions] = useState<string[]>([]);
  const [isGeneratingSuggestions, setIsGeneratingSuggestions] = useState<boolean>(false);
  const [objectSuggestions, setObjectSuggestions] = useState<string[]>([]);
  const [isGeneratingObjectSuggestions, setIsGeneratingObjectSuggestions] = useState<boolean>(false);
  const [fidelity, setFidelity] = useState(75);

  // 3D Model State
  const [modelFileUrl, setModelFileUrl] = useState<string | null>(null);
  const [isHandTracking, setIsHandTracking] = useState(false);

  const [envHistory, setEnvHistory] = useState<HistoryStep[]>([]);
  const [envHistoryIndex, setEnvHistoryIndex] = useState<number>(-1);
  const [objectHistory, setObjectHistory] = useState<HistoryStep[]>([]);
  const [objectHistoryIndex, setObjectHistoryIndex] = useState<number>(-1);
  const [generatorHistory, setGeneratorHistory] = useState<HistoryStep[]>([]);
  const [generatorHistoryIndex, setGeneratorHistoryIndex] = useState<number>(-1);

  // Paste functionality
  const [pasteTarget, setPasteTarget] = useState<'original' | 'style'>('original');

  // OBS State
  const [isObsConnected, setIsObsConnected] = useState(false);
  const [isObsConnecting, setIsObsConnecting] = useState(false);
  const [obsError, setObsError] = useState<string | null>(null);
  const [obsSceneItems, setObsSceneItems] = useState<ObsSceneItem[]>([]);
  const [obsObjectScale, setObsObjectScale] = useState(25);
  const [isObsTrayExpanded, setIsObsTrayExpanded] = useState(false);
  const currentSceneName = useRef<string | null>(null);
  const createdSourceNames = useRef<Set<string>>(new Set());
  
  const originalImage = mode === 'environment' ? envOriginalImage : objectOriginalImage;
  const originalImageAspectRatio = mode === 'environment' ? envOriginalImageAspectRatio : objectOriginalImageAspectRatio;
  const editedImage = envHistory[envHistoryIndex]?.image ?? null;
  const displayedObjectImage = objectHistory[objectHistoryIndex]?.image ?? null;
  const displayedGeneratedObjectImage = generatorHistory[generatorHistoryIndex]?.image ?? null;
  const displayedOriginalImage = mode === 'environment' ? (envCleanedImage || envOriginalImage) : objectOriginalImage;
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  // OBS Functions
  const fetchObsSceneItems = async () => {
    if (!isObsConnected || !currentSceneName.current) return;
    try {
      const { sceneItems } = await obs.call('GetSceneItemList', { sceneName: currentSceneName.current });
      const filteredItems = (sceneItems as any[]).filter(item => createdSourceNames.current.has(item.sourceName));
      setObsSceneItems(filteredItems.map(item => ({
        itemId: item.sceneItemId,
        sourceName: item.sourceName,
        isVisible: item.sceneItemEnabled,
      })));
    } catch (error) {
      console.error('Failed to fetch OBS scene items:', error);
      setObsError('Could not fetch scene items.');
    }
  };

  const setupObsListeners = () => {
    const onSceneChanged = async () => {
        try {
            const { sceneName } = await obs.call('GetCurrentProgramScene');
            currentSceneName.current = sceneName;
            await fetchObsSceneItems();
        } catch(e) { console.error(e); }
    };
    
    const onConnectionClosed = (data: { code: number; reason: string }) => {
        if (data.code !== 1000) {
            console.warn('OBS connection lost unexpectedly:', data);
            setObsError(`Connection to OBS lost: ${data.reason || 'Unknown reason'} (Code: ${data.code})`);
        } else {
            console.log('OBS connection closed.');
            setObsError(null);
        }
        setIsObsConnected(false);
        setObsSceneItems([]);
        currentSceneName.current = null;
        createdSourceNames.current.clear();
    };

    obs.on('CurrentProgramSceneChanged', onSceneChanged);
    obs.on('SceneItemListReindexed', fetchObsSceneItems);
    obs.on('SceneItemCreated', fetchObsSceneItems);
    obs.on('SceneItemRemoved', fetchObsSceneItems);
    obs.on('SceneItemEnableStateChanged', fetchObsSceneItems);
    obs.on('ConnectionClosed', onConnectionClosed as any);

    return () => {
        obs.off('CurrentProgramSceneChanged', onSceneChanged);
        obs.off('SceneItemListReindexed', fetchObsSceneItems);
        obs.off('SceneItemCreated', fetchObsSceneItems);
        obs.off('SceneItemRemoved', fetchObsSceneItems);
        obs.off('SceneItemEnableStateChanged', fetchObsSceneItems);
        obs.off('ConnectionClosed', onConnectionClosed as any);
    };
  };

  const handleObsConnect = async (address: string, password?: string) => {
    setIsObsConnecting(true);
    setObsError(null);
    try {
      await obs.connect(address, password);
      setIsObsConnected(true);
      const { sceneName } = await obs.call('GetCurrentProgramScene');
      currentSceneName.current = sceneName;
      await fetchObsSceneItems();
      localStorage.setItem('obs-address', address);
      if(password) localStorage.setItem('obs-password', password);
    } catch (error: any) {
      console.error('OBS Connection Error:', error);
      let message = 'Failed to connect. Is OBS running with obs-websocket installed? Check the server address and port.';
      
      if (error?.code) {
        switch (error.code) {
          case 4009:
            message = 'Authentication failed. Please check your password.';
            break;
          default:
            message = `Connection failed with code ${error.code}. ${error.reason || 'Please check OBS and obs-websocket settings.'}`;
            break;
        }
      } else if (error?.message) {
        if (error.message.includes('Authentication required')) {
            message = 'Authentication required. Please provide a password.';
        } else if (error.message.includes('Failed to connect')) {
            // Let the default message handle this.
        } else {
            message = `Connection failed: ${error.message}`;
        }
      }
      
      setObsError(message);
      setIsObsConnected(false);
    } finally {
      setIsObsConnecting(false);
    }
  };

  const handleObsDisconnect = async () => {
    await obs.disconnect();
  };

  useEffect(() => {
    if (isObsConnected) {
      const cleanup = setupObsListeners();
      return cleanup;
    }
  }, [isObsConnected]);

  const handleAddToObs = useCallback(async (image: ImageFile | null): Promise<void> => {
    if (!isObsConnected || !image || !currentSceneName.current) return;
    
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = async () => {
          try {
            const baseName = image.name.split('.')[0].replace(/[^a-zA-Z0-9]/g, '') || 'asset';
            const sourceName = `CreativeStudio-${baseName}-${Date.now()}`;
            
            createdSourceNames.current.add(sourceName);

            // Simple HTML wrapper for the image
            const htmlContent = `
              <!DOCTYPE html>
              <html lang="en">
                <head>
                  <meta charset="UTF-8">
                  <style>
                    html, body { margin: 0; padding: 0; overflow: hidden; background-color: transparent; width: 100%; height: 100%; }
                    img { display: block; width: 100%; height: 100%; object-fit: contain; }
                  </style>
                </head>
                <body>
                  <img src="${image.base64}" />
                </body>
              </html>
            `.trim();
    
            const htmlDataUri = `data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`;
    
            const outputImage = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
            const isScalableObject = (mode === 'object' || mode === 'generator') && image === outputImage;
            
            // Create input at FULL resolution for best quality
            const response = await obs.call('CreateInput', {
              sceneName: currentSceneName.current!,
              inputName: sourceName,
              inputKind: 'browser_source',
              inputSettings: {
                url: htmlDataUri,
                width: img.width,
                height: img.height,
                fps: 30,
                shutdown: false,
              },
              sceneItemEnabled: true,
            });

            // Apply scaling via Transform if needed (for objects)
            if (isScalableObject) {
                const scaleFactor = obsObjectScale / 100;
                // Get the Scene Item ID from the response or fetch it if necessary (v5 returns it)
                const sceneItemId = (response as any).sceneItemId;
                
                if (sceneItemId !== undefined) {
                    await obs.call('SetSceneItemTransform', {
                        sceneName: currentSceneName.current!,
                        sceneItemId: sceneItemId,
                        sceneItemTransform: {
                            scaleX: scaleFactor,
                            scaleY: scaleFactor
                        }
                    });
                }
            }
    
            await fetchObsSceneItems();
            resolve();
          } catch (error) {
            console.error('Failed to add to OBS:', error);
            setObsError('Could not add image to OBS.');
            resolve();
          }
        };
        img.onerror = (e) => {
            console.error("Image failed to load for OBS addition");
            reject(e);
        }
        img.src = image.base64;
    });
  }, [isObsConnected, mode, displayedObjectImage, displayedGeneratedObjectImage, obsObjectScale]);

  const handleToggleObsItemVisibility = async (itemId: number, isVisible: boolean) => {
    if (!isObsConnected || !currentSceneName.current) return;
    try {
      await obs.call('SetSceneItemEnabled', {
        sceneName: currentSceneName.current,
        sceneItemId: itemId,
        sceneItemEnabled: !isVisible,
      });
      await fetchObsSceneItems();
    } catch (error) {
      console.error('Failed to toggle OBS item visibility:', error);
      setObsError('Could not toggle item visibility.');
    }
  };

  const handleRemoveObsItem = async (itemId: number, sourceName: string) => {
    if (!isObsConnected || !currentSceneName.current) return;
    try {
      await obs.call('RemoveSceneItem', { sceneName: currentSceneName.current, sceneItemId: itemId });
      createdSourceNames.current.delete(sourceName);
      await fetchObsSceneItems();
    } catch (error) {
      console.error('Failed to remove OBS item:', error);
      setObsError('Could not remove item.');
    }
  };
  
  useEffect(() => {
    try {
      const storedHistory = localStorage.getItem('promptHistory');
      if (storedHistory) {
        setPromptHistory(JSON.parse(storedHistory));
      }
    } catch (e) {
      console.error("Failed to parse prompt history from localStorage", e);
      localStorage.removeItem('promptHistory');
    }
  }, []);
  
  useEffect(() => {
    if (editedImage) {
      getImageAspectRatio(editedImage).then(setEditedImageAspectRatio);
    } else {
      setEditedImageAspectRatio(undefined);
    }
  }, [editedImage]);

  useEffect(() => {
    const currentObjectImage = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
    if ((mode === 'object' || mode === 'generator') && currentObjectImage) {
        const objectName = (mode === 'object' ? currentObjectImage.name.split('.')[0].replace(/[_-]/g, ' ').trim() : lastObjectGenPrompt);
        if (objectName) {
            setIsGeneratingObjectSuggestions(true);
            setObjectSuggestions([]); // Clear old suggestions
            getObjectReimaginationSuggestions(objectName, lastEnvPrompt)
                .then(result => {
                    if (result.data) {
                        setObjectSuggestions(result.data);
                    } else if (result.error) {
                        console.error('Failed to get object suggestions:', result.error);
                        setObjectSuggestions([]);
                    }
                })
                .finally(() => {
                    setIsGeneratingObjectSuggestions(false);
                });
        }
    } else {
        setObjectSuggestions([]);
    }
  }, [displayedObjectImage, displayedGeneratedObjectImage, mode, lastEnvPrompt, lastObjectGenPrompt]);

  const addEnvHistoryStep = (newImage: ImageFile) => {
    const newHistory = envHistory.slice(0, envHistoryIndex + 1);
    newHistory.push({ image: newImage });
    setEnvHistory(newHistory);
    setEnvHistoryIndex(newHistory.length - 1);
  };
  
  const addObjectHistoryStep = (newImage: ImageFile) => {
    const newHistory = objectHistory.slice(0, objectHistoryIndex + 1);
    newHistory.push({ image: newImage });
    setObjectHistory(newHistory);
    setObjectHistoryIndex(newHistory.length - 1);
  };

  const addGeneratorHistoryStep = (newImage: ImageFile) => {
    const newHistory = generatorHistory.slice(0, generatorHistoryIndex + 1);
    newHistory.push({ image: newImage });
    setGeneratorHistory(newHistory);
    setGeneratorHistoryIndex(newHistory.length - 1);
  };

  const getImageAspectRatio = (imageFile: ImageFile): Promise<number> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve(img.width / img.height);
      };
      img.onerror = () => {
        resolve(16 / 9); // Default on error
      };
      img.src = imageFile.base64;
    });
  };

  const handleImageSelect = useCallback(async (image: ImageFile | null) => {
    setError(null);
    setFullScreenshot(null);
    setModelFileUrl(null); // Clear 3D model when an image is selected
    setIsHandTracking(false);
  
    if (!image) {
      // Clear image for the current mode
      if (mode === 'environment') {
        setEnvOriginalImage(null);
        setEnvOriginalImageAspectRatio(undefined);
        setEnvHistory([]); setEnvHistoryIndex(-1); setChatSession(null); setMaskImage(null); setRefinementSuggestions([]); setEnvCleanedImage(null);
      } else {
        setObjectOriginalImage(null);
        setObjectOriginalImageAspectRatio(undefined);
        setObjectHistory([]); setObjectHistoryIndex(-1);
      }
      if (streamRef.current) handleStopCapture();
      return;
    }

    let processedImage = image;
    try {
      processedImage = await compressImage(image);
    } catch (e) {
      const errorMessage = e instanceof Error ? `Image compression failed: ${e.message}` : 'Image compression failed.';
      setError(errorMessage + " Using original image.");
    }

    const ar = await getImageAspectRatio(processedImage);

    if (mode === 'environment') {
      setEnvOriginalImage(processedImage);
      setEnvOriginalImageAspectRatio(ar);
      setEnvHistory([]);
      setEnvHistoryIndex(-1);
      setChatSession(null);
      setMaskImage(null);
      setRefinementSuggestions([]);
      setEnvCleanedImage(null);

      setLoadingState('removing_person');
      const removalResult = await removePeopleFromImage(processedImage);
      setLoadingState(null);

      if (removalResult.error) {
        setError(`Automatic person removal failed: ${removalResult.error}. You can try the removal again manually.`);
      } else if (removalResult.data) {
        setEnvCleanedImage(removalResult.data);
      }

    } else { 
      setObjectHistory([]);
      setObjectHistoryIndex(-1);
      setObjectOriginalImage(processedImage);
      setObjectOriginalImageAspectRatio(ar);
      handleExtractObject(processedImage, '');
    }
  
    if (streamRef.current) {
      handleStopCapture();
    }
  }, [mode]);

  const handleModelSelect = (file: File) => {
      if (modelFileUrl) {
          URL.revokeObjectURL(modelFileUrl);
      }
      
      const url = URL.createObjectURL(file);
      setModelFileUrl(url);
      setIsHandTracking(false); // Reset hand tracking when loading new model
      
      setGeneratorHistory([]);
      setGeneratorHistoryIndex(-1);
  };

  const handleClose3DViewer = () => {
      if (modelFileUrl) URL.revokeObjectURL(modelFileUrl);
      setModelFileUrl(null);
  }

  const handleStartHandTracking = () => {
    if (!modelFileUrl) {
        setError("Please load a 3D model first.");
        return;
    }
    setIsHandTracking(true);
  };

  const handleStyleImageSelect = useCallback(async (image: ImageFile | null) => {
    setError(null);
    if (image) {
      try {
        const compressed = await compressImage(image);
        setStyleImage(compressed);
      } catch (e)
      {
        if (e instanceof Error) setError(`Style image compression failed: ${e.message}`);
        else setError('Style image compression failed.');
        setStyleImage(image);
      }
    } else {
      setStyleImage(null);
    }
  }, []);

    useEffect(() => {
        const handlePaste = (event: ClipboardEvent) => {
            const file = event.clipboardData?.files?.[0];
            if (file && file.type.startsWith('image/')) {
                event.preventDefault();
                const reader = new FileReader();
                reader.onloadend = () => {
                    const newImage: ImageFile = {
                        base64: reader.result as string,
                        mimeType: file.type,
                        name: file.name || `pasted-image.${file.type.split('/')[1]}`,
                    };
                    if (pasteTarget === 'original') {
                        handleImageSelect(newImage);
                    } else if (pasteTarget === 'style' && mode === 'environment') {
                        handleStyleImageSelect(newImage);
                    }
                };
                reader.readAsDataURL(file);
            }
        };
        window.addEventListener('paste', handlePaste);
        return () => window.removeEventListener('paste', handlePaste);
    }, [pasteTarget, mode, handleImageSelect, handleStyleImageSelect]);

  const cropImageByCoords = (imageFile: ImageFile, box: BoundingBox): Promise<ImageFile> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = box.width;
        canvas.height = box.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
          const croppedBase64 = canvas.toDataURL(imageFile.mimeType);
          resolve({
            ...imageFile,
            base64: croppedBase64,
          });
        } else {
            reject(new Error("Could not get canvas context for cropping."));
        }
      };
      img.onerror = () => {
        reject(new Error("Failed to load image for cropping."));
      };
      img.src = imageFile.base64;
    });
  };

  const captureFrame = (): ImageFile | null => {
    if (!streamRef.current) {
        setError("No active screen capture session.");
        return null;
    }
    const video = videoRef.current;
    if (!video) {
        setError("Video element not ready.");
        return null;
    }
    if (video.videoWidth === 0 || video.videoHeight === 0) {
        setError("Video stream not ready. Please try again.");
        return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        setError("Could not get canvas context for capture.");
        return null;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const mimeType = 'image/jpeg';
    const base64 = canvas.toDataURL(mimeType);

    return { base64, mimeType, name: 'screenshot.jpg' };
  };

  const handleRecapture = () => {
    const frame = captureFrame();
    if (frame) {
      setFullScreenshot(frame);
    }
  };

  const handleStartCapture = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30, max: 30 } }, audio: false,
      });
      stream.getTracks()[0].onended = handleStopCapture;
      streamRef.current = stream;
      
      if (!videoRef.current) {
        videoRef.current = document.createElement('video');
      }
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();

      setTimeout(() => {
        const frame = captureFrame();
        if (frame) {
            setFullScreenshot(frame);
            setIsCapturing(true);
            setIsCropping(true);
        } else {
          handleStopCapture();
        }
      }, 100);

    } catch (err) {
        console.error("Error starting screen capture:", err);
        setError("Could not start screen capture. Please grant permission.");
        setIsCapturing(false);
    }
  };
  
  const handleStopCapture = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCapturing(false);
    setFullScreenshot(null);
    setIsCropping(false);
  };

  const handleStartWebcamCapture = () => {
    setError(null);
    setIsCapturingWebcam(true);
  }

  const handleConfirmWebcamCapture = async (image: ImageFile) => {
    setIsCapturingWebcam(false);
    await handleImageSelect(image);
  }

  const handleCancelWebcamCapture = () => {
    setIsCapturingWebcam(false);
  }
  
  const startEnvironmentGeneration = async (imageToTransform: ImageFile, themePrompt: string) => {
    setLoadingState('editing');
    const themeForSuggestions = themePrompt.trim() ? themePrompt.trim() : (styleImage ? "the provided visual style" : "");

    const systemInstruction = `You are a world-class interior designer with a touch of magic. Your goal is to transform the environment of a room.

CRITICAL DIRECTIVE:
**PRESERVE FURNITURE & LAYOUT:** The user's room, including its specific furniture, objects, and overall layout, is SACROSANCT. You MUST NOT add, remove, or significantly reposition major items from the original image unless explicitly told to. Your task is to re-skin and re-imagine what's already there.

**HANDLE PEOPLE (IF PRESENT):** If the input image contains people or animals, you must REMOVE them and realistically reconstruct the background behind them as part of the transformation.

Analyze the theme provided (from text, a style image, or both) and apply it to the existing scene:
- If the theme is INDOOR (e.g., 'cozy library', 'futuristic lab'), you MUST preserve the original room's structure (walls, windows, doors). Re-decorate the surfaces, change the materials of the furniture, and adjust the lighting to match the theme.
- If the theme is OUTDOOR or OPEN (e.g., 'enchanted forest', 'beach paradise'), you MUST realistically REMOVE the walls and ceiling, replacing them with the described environment. The furniture and objects from the original room MUST remain exactly where they are, now integrated into the new open scene. Imagine the walls just disappeared.

Key Rules to Follow AT ALL TIMES:
1.  **PRESERVE, DON'T REPLACE:** The core furniture and objects from the original image are the main characters. Keep them.
2.  **INTEGRATE SEAMLESSLY:** Ensure all objects, original and new, have lighting and shadows that are consistent with the new environment.
3.  **MAINTAIN PERSPECTIVE:** The original camera angle and perspective must be perfectly maintained.
4.  **QUALITY:** The final image must be photorealistic and high-quality.
5.  **REFINEMENT:** On follow-up prompts, apply the user's refinement to the PREVIOUSLY generated image, not the original.`;
  
    try {
      const newChat = ai.chats.create({
        model: 'gemini-2.5-flash-image',
        config: {
          systemInstruction,
          responseModalities: ['IMAGE'],
        },
      });
      setChatSession(newChat);
  
      const messageParts: (string | { inlineData: { data: string; mimeType: string; }; } | { text: string; })[] = [
        { inlineData: { data: imageToTransform.base64.split(',')[1], mimeType: imageToTransform.mimeType } },
      ];
  
      let themeInstruction = "";
      if (styleImage) {
        messageParts.push({ inlineData: { data: styleImage.base64.split(',')[1], mimeType: styleImage.mimeType } });
        themeInstruction = "Use the second image as a style reference";
        if (themePrompt.trim()) {
          themeInstruction += ` and also incorporate the theme: "${themePrompt}".`;
        } else {
          themeInstruction += ".";
        }
      } else {
        themeInstruction = `Transform the room based on this theme: "${themePrompt}".`;
      }
      
      messageParts.push({ text: themeInstruction });
  
      const response = await newChat.sendMessage({ message: messageParts});
      
      const candidate = response?.candidates?.[0];
      if (!candidate) {
          const promptFeedback = response?.promptFeedback;
          if (promptFeedback?.blockReason) {
              throw new Error(`Request was blocked: ${promptFeedback.blockReason}.`);
          }
          throw new Error('No candidates were returned by the model. The request may have been blocked or filtered.');
      }
      if (candidate.finishReason && candidate.finishReason !== 'STOP') {
          if (candidate.finishReason === 'SAFETY') {
              throw new Error(`Image generation failed due to safety policies. Please try a different image or prompt.`);
          }
          throw new Error(`Image generation stopped unexpectedly with reason: ${candidate.finishReason}.`);
      }
      const parts = candidate.content?.parts;
      if (!parts || parts.length === 0) {
          throw new Error('Model did not return any content parts.');
      }
  
      for (const part of parts) {
        if (part.inlineData) {
          const transformedImage = {
            base64: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            mimeType: part.inlineData.mimeType,
            name: `edited-${originalImage?.name || 'image.jpg'}`,
          };
  
          const targetAspectRatio = 16 / 9;
          const isOriginalCloseTo16x9 = originalImageAspectRatio ? Math.abs(originalImageAspectRatio - targetAspectRatio) < 0.05 : false;
          
          addEnvHistoryStep(transformedImage);
          
          if (!isOriginalCloseTo16x9) {
              const generatedAspectRatio = await getImageAspectRatio(transformedImage);
              const aspectRatioDifference = Math.abs(generatedAspectRatio - targetAspectRatio);
              if (aspectRatioDifference > 0.05) { 
                setLoadingState('extending');
                const extensionResult = await extendImageTo16x9(transformedImage);
                if (extensionResult.error) {
                  setError(`Image generated, but failed to extend to 16:9: ${extensionResult.error}`);
                } else if (extensionResult.data) {
                  addEnvHistoryStep(extensionResult.data);
                }
              }
          }
      
          if (themeForSuggestions) {
              setIsGeneratingSuggestions(true);
              getRefinementSuggestions(themeForSuggestions).then(result => {
                  if (result.error) {
                    console.error('Failed to get refinement suggestions:', result.error);
                  } else if (result.data) {
                    setRefinementSuggestions(result.data);
                  }
              }).finally(() => {
                  setIsGeneratingSuggestions(false);
              });
          }
          setLoadingState(null);
          return;
        }
      }
      throw new Error('No image was generated by the model.');
    } catch (e) {
      if (e instanceof Error) setError(e.message);
      else setError('An unknown error occurred during generation.');
      setLoadingState(null);
    }
  };

  const handleGenerate = async (prompt: string) => {
    if (maskImage && editedImage) {
      setLoadingState('inpainting');
      setError(null);
      const result = await inpaintImage(editedImage, maskImage, prompt);
      setLoadingState(null);
      if (result.error) {
        setError(result.error);
      } else if (result.data) {
        addEnvHistoryStep(result.data);
        setMaskImage(null);
      }
      return;
    }

    const imageToTransform = envCleanedImage || originalImage;

    if (imageToTransform) {
      if(prompt.trim()){
        setLastEnvPrompt(prompt.trim());
        const newHistory = [prompt.trim(), ...promptHistory.filter(p => p !== prompt.trim())].slice(0, 10);
        setPromptHistory(newHistory);
        localStorage.setItem('promptHistory', JSON.stringify(newHistory));
      }

      setEnvHistory([]);
      setEnvHistoryIndex(-1);
      setEditedImageAspectRatio(undefined);
      setChatSession(null);
      setError(null);
      setMaskImage(null);
      setRefinementSuggestions([]);
      setIsGeneratingSuggestions(false);
      
      await startEnvironmentGeneration(imageToTransform, prompt);
    }
  };


  const handleRefinement = async (refinementPrompt: string) => {
    if (!chatSession) {
      setError("No active session. Please start a new generation.");
      return;
    }
    setLoadingState('refining');
    setError(null);

    try {
      const response = await chatSession.sendMessage({ message: refinementPrompt });

      const candidate = response?.candidates?.[0];
      if (!candidate) {
          const promptFeedback = response?.promptFeedback;
          if (promptFeedback?.blockReason) {
              throw new Error(`Request was blocked: ${promptFeedback.blockReason}.`);
          }
          throw new Error('No candidates were returned by the model. The request may have been blocked or filtered.');
      }
      if (candidate.finishReason && candidate.finishReason !== 'STOP') {
          if (candidate.finishReason === 'SAFETY') {
              throw new Error(`Image generation failed due to safety policies. Please try a different image or prompt.`);
          }
          throw new Error(`Image generation stopped unexpectedly with reason: ${candidate.finishReason}.`);
      }
      const parts = candidate.content?.parts;
      if (!parts || parts.length === 0) {
          throw new Error('Model did not return any content parts.');
      }

      for (const part of parts) {
        if (part.inlineData) {
          const refinedImage = {
            base64: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            mimeType: part.inlineData.mimeType,
            name: `refined-${originalImage?.name || 'image'}`,
          };
          addEnvHistoryStep(refinedImage);
          
          setIsGeneratingSuggestions(true);
          getRefinementSuggestions(refinementPrompt).then(result => {
              if (result.error) {
                console.error('Failed to get new refinement suggestions:', result.error);
              } else if (result.data) {
                setRefinementSuggestions(result.data);
              }
          }).finally(() => {
              setIsGeneratingSuggestions(false);
          });
          
          return;
        }
      }
      throw new Error('No image was generated for the refinement.');
    } catch(e) {
        if (e instanceof Error) setError(e.message);
        else setError('An unknown error occurred during refinement.');
    } finally {
        setLoadingState(null);
    }
  };

  const handleRegenerate = async () => {
    if ((envCleanedImage || originalImage) && lastEnvPrompt) {
        setEnvHistory([]);
        setEnvHistoryIndex(-1);
        setError(null);
        setMaskImage(null);
        
        const imageToTransform = envCleanedImage || originalImage!;
        await startEnvironmentGeneration(imageToTransform, lastEnvPrompt);
    } else {
      setError("Could not find the required data (image or last prompt) to regenerate.");
    }
  };

  const handleRemovePerson = async () => {
    if (!envOriginalImage) return;
    setLoadingState('removing_person');
    setError(null);
    const result = await removePeopleFromImage(envOriginalImage);
    setLoadingState(null);
    if (result.error) {
        setError(result.error);
    } else if (result.data) {
        setEnvCleanedImage(result.data);
    }
  };
  
  const handleRevertOriginal = () => {
      setEnvCleanedImage(null);
  };

  const handleExtractObject = async (image: ImageFile, prompt: string) => {
    setLoadingState('extracting');
    setError(null);
    setObjectHistory([]);
    setObjectHistoryIndex(-1);

    try {
        const result = await extractObjectFromImage(image, prompt);
        if (result.error) {
            setError(result.error);
        } else if (result.data) {
            setObjectHistory([{ image: result.data }]);
            setObjectHistoryIndex(0);
            setPrompt(''); 
        }
    } catch (e) {
        const message = e instanceof Error ? e.message : 'An unknown error occurred during object extraction.';
        setError(message);
    } finally {
        setLoadingState(null);
    }
  };
  
  const handleReimagineObject = async (prompt: string) => {
    const objectToReimagine = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
    if (!objectToReimagine) return;

    setLoadingState('reimagining');
    setError(null);

    try {
        const result = await reimagineObject(objectToReimagine, prompt);
        if (result.error) {
            setError(result.error);
        } else if (result.data) {
            if (mode === 'object') {
              addObjectHistoryStep(result.data);
            } else {
              addGeneratorHistoryStep(result.data);
            }
        }
    } catch (e) {
        const message = e instanceof Error ? e.message : 'An unknown error occurred during object reimagining.';
        setError(message);
    } finally {
        setLoadingState(null);
    }
  };

  const handleGenerateObject = async (prompt: string) => {
    setLoadingState('generating_object');
    setError(null);
    setGeneratorHistory([]);
    setGeneratorHistoryIndex(-1);
    setLastObjectGenPrompt(prompt);
    setModelFileUrl(null); // Ensure 3D model is cleared

    try {
        const result = await generateObjectFromPrompt(prompt);
        if (result.error) {
            setError(result.error);
        } else if (result.data) {
            addGeneratorHistoryStep(result.data);
            setPrompt(''); 
        }
    } catch (e) {
        const message = e instanceof Error ? e.message : 'An unknown error occurred during object generation.';
        setError(message);
    } finally {
        setLoadingState(null);
    }
  };

  const handlePrimaryAction = (currentPrompt: string) => {
    if (mode === 'environment') {
      handleGenerate(currentPrompt);
    } else if (mode === 'object') {
      if (displayedObjectImage) {
        handleReimagineObject(currentPrompt);
      } else if (originalImage) {
        handleExtractObject(originalImage, currentPrompt);
      } else {
        setError("Please provide an image first to extract an object from.");
      }
    } else if (mode === 'generator') {
      if (displayedGeneratedObjectImage) {
        handleReimagineObject(currentPrompt);
      } else {
        handleGenerateObject(currentPrompt);
      }
    }
  };
  
  const handleDownload = () => {
    if (!editedImage) return;
    const link = document.createElement('a');
    link.href = editedImage.base64;
    const fileExtension = editedImage.mimeType.split('/')[1] || 'png';
    const originalFileName = originalImage?.name.split('.')[0] || 'image';
    link.download = `${originalFileName}-edited.${fileExtension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  
  const handleDownloadExtractedObject = () => {
    const objectToDownload = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
    if (!objectToDownload) return;
    const link = document.createElement('a');
    link.href = objectToDownload.base64;
    link.download = objectToDownload.name; 
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadOriginal = () => {
    if (!originalImage) return;
    const link = document.createElement('a');
    link.href = originalImage.base64;
    const fileExtension = originalImage.mimeType.split('/')[1] || 'png';
    const originalFileName = originalImage.name.split('.')[0] || 'image';
    link.download = `${originalFileName}.${fileExtension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleConfirmCrop = async (box: BoundingBox) => {
    if (!fullScreenshot) return;

    setIsCropping(false);
    setError(null);
    
    try {
        const croppedImage = await cropImageByCoords(fullScreenshot, box);
        await handleImageSelect(croppedImage);
    } catch(e) {
        if (e instanceof Error) setError(e.message);
        else setError('Failed to process the cropped image.');
    } finally {
        handleStopCapture();
    }
  };

  const handleConfirmMask = (mask: ImageFile) => {
    setMaskImage(mask);
    setIsMasking(false);
  };

  const handleApplyFidelity = async () => {
    if (!originalImage || !editedImage) {
        setError("Original and transformed images must be present to perform this action.");
        return;
    }
    setLoadingState('making_similar');
    setError(null);
    
    const result = await regenerateWithFidelity(originalImage, editedImage, fidelity);
    setLoadingState(null);

    if (result.error) {
      setError(result.error);
    } else if (result.data) {
      addEnvHistoryStep(result.data);
    }
  };
  
  const handleRemoveBackground = async () => {
    const imageToProcess = mode === 'environment' 
      ? editedImage 
      : (mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage);

    if (!imageToProcess) return;
  
    setLoadingState('removing_background');
    setError(null);
  
    try {
      const result = await removeBackgroundCloudinary(imageToProcess);
      if (result.error) {
        setError(result.error);
      } else if (result.data) {
        if (mode === 'environment') {
          addEnvHistoryStep(result.data);
        } else if (mode === 'object') {
          addObjectHistoryStep(result.data);
        } else {
          addGeneratorHistoryStep(result.data);
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'An unknown error occurred during background removal.';
      setError(message);
    } finally {
      setLoadingState(null);
    }
  };

  const handleEnvUndo = () => {
    if (envHistoryIndex > 0) {
      setEnvHistoryIndex(envHistoryIndex - 1);
    }
  };

  const handleEnvRedo = () => {
    if (envHistoryIndex < envHistory.length - 1) {
      setEnvHistoryIndex(envHistoryIndex + 1);
    }
  };

  const handleObjectUndo = () => {
    if (objectHistoryIndex > 0) {
      setObjectHistoryIndex(objectHistoryIndex - 1);
    }
  };

  const handleObjectRedo = () => {
    if (objectHistoryIndex < objectHistory.length - 1) {
      setObjectHistoryIndex(objectHistoryIndex + 1);
    }
  };

  const handleGeneratorUndo = () => {
    if (generatorHistoryIndex > 0) {
        setGeneratorHistoryIndex(generatorHistoryIndex - 1);
    }
  };

  const handleGeneratorRedo = () => {
    if (generatorHistoryIndex < generatorHistory.length - 1) {
        setGeneratorHistoryIndex(generatorHistoryIndex + 1);
    }
  };

  const handleStartComposition = () => {
    const objectToCompose = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
    if (editedImage && objectToCompose) {
      setIsComposing(true);
    } else {
      setError("An environment and an object are needed to start composition.");
    }
  };

  const handleConfirmComposition = async (transform: ObjectTransform) => {
    const objectToCompose = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
    if (!editedImage || !objectToCompose) {
        setError("Missing images for composition.");
        setIsComposing(false);
        return;
    }

    setLoadingState('blending');
    setError(null);
    setIsComposing(false);

    const result = await blendObjectIntoScene(editedImage, objectToCompose, transform);
    
    setLoadingState(null);
    if (result.error) {
        setError(result.error);
    } else if (result.data) {
        addEnvHistoryStep(result.data);
    }
  };

  const handleCancelComposition = () => {
    setIsComposing(false);
  };

  const handleNewObjectGeneration = () => {
    setGeneratorHistory([]);
    setGeneratorHistoryIndex(-1);
    setPrompt('');
    setObjectSuggestions([]);
    setLastObjectGenPrompt('');
    setModelFileUrl(null);
    setIsHandTracking(false);
  };
  
  // 3D Capture
  const handle3DSnapshot = (image: ImageFile) => {
      addGeneratorHistoryStep(image);
  }

  const objectToCompose = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;
  if (isComposing && editedImage && objectToCompose) {
    return <CompositionView 
        environmentImage={editedImage}
        objectImage={objectToCompose}
        onConfirm={handleConfirmComposition}
        onCancel={handleCancelComposition}
    />
  }

  if (isCapturingWebcam) {
    return <WebcamCaptureView onConfirm={handleConfirmWebcamCapture} onCancel={handleCancelWebcamCapture} />
  }

  if (isMasking && editedImage) {
    return <MaskingView image={editedImage} onConfirm={handleConfirmMask} onCancel={() => setIsMasking(false)} />
  }

  if (isCropping && fullScreenshot) {
    return <CropView 
      image={fullScreenshot} 
      onConfirm={handleConfirmCrop}
      onRecapture={handleRecapture}
      onCancel={handleStopCapture} 
    />
  }

  const ImagePlaceholder = () => (
    <div className="w-full h-full flex items-center justify-center text-gray-400 p-4">
      <p className="text-center">Capture or upload an image to begin</p>
    </div>
  );
  
  const EditedImagePlaceholder = () => (
    <div className="w-full h-full flex items-center justify-center text-gray-400">
      <p className="text-center">Your transformed image will appear here</p>
    </div>
  );
  
  const ExtractedObjectPlaceholder = () => (
    <div className="w-full h-full flex items-center justify-center text-gray-400">
      <p className="text-center">Your extracted object will appear here</p>
    </div>
  );

  const GeneratedObjectPlaceholder = () => (
    <div className="w-full h-full flex items-center justify-center text-gray-400">
      <p className="text-center">Describe to generate <br/> OR <br/> Search Sketchfab for 3D</p>
    </div>
  );
  
  const loadingMessages: { [key in LoadingState]: string } = {
    editing: 'Transforming environment...',
    extending: 'Extending image to 16:9...',
    refining: 'Refining your vision...',
    making_similar: 'Applying fidelity changes...',
    inpainting: 'Applying selective edit...',
    extracting: 'Extracting & enhancing object...',
    reimagining: 'Reimagining object...',
    removing_background: 'Removing background...',
    removing_person: 'Removing person from scene...',
    blending: 'Blending object into scene...',
    generating_object: 'Generating your object...',
  };

  const getOutputPanelLoadingMessage = (): string | undefined => {
    if (!loadingState || loadingState === 'removing_person') return undefined;

    const isEnvLoading = mode === 'environment' && ['editing', 'extending', 'refining', 'making_similar', 'inpainting', 'blending', 'reimagining', 'removing_background'].includes(loadingState);
    const isObjectLoading = mode === 'object' && ['extracting', 'reimagining', 'removing_background'].includes(loadingState);
    const isGeneratorLoading = mode === 'generator' && ['generating_object', 'reimagining', 'removing_background'].includes(loadingState);

    if (isEnvLoading || isObjectLoading || isGeneratorLoading) {
        return loadingMessages[loadingState];
    }

    return undefined;
  };

  const outputImage = mode === 'environment' 
    ? editedImage 
    : (mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage);

  const controlPanelObjectImage = mode === 'object' ? displayedObjectImage : displayedGeneratedObjectImage;

  const canShowRemoveBackground = (mode === 'environment' && editedImage) || ((mode === 'object' || mode === 'generator') && outputImage);

  return (
    <div className="h-screen bg-gray-950/50 text-gray-200 flex flex-col font-sans">
        <div className="px-6 pt-6">
            <Header mode={mode} onModeChange={setMode} />
        </div>
        <main className="flex-grow flex flex-row gap-6 p-6 overflow-hidden">
          {/* Image Panels */}
          <div className="flex-1 grid grid-cols-2 gap-6">
            {mode !== 'generator' && (
              <ImageDisplay 
                label={mode === 'environment' && envCleanedImage ? "Original (Cleaned)" : "Original"}
                image={displayedOriginalImage}
                placeholder={<ImagePlaceholder />}
                loadingMessage={loadingState === 'removing_person' ? loadingMessages[loadingState] : undefined}
                aspectRatio={originalImageAspectRatio}
                onAdjustCrop={fullScreenshot ? () => setIsCropping(true) : undefined}
                onDownload={originalImage ? handleDownloadOriginal : undefined}
                onAddToObs={isObsConnected ? () => handleAddToObs(displayedOriginalImage) : undefined}
                onRemovePerson={mode === 'environment' && originalImage && !envCleanedImage && !loadingState ? handleRemovePerson : undefined}
                onRevert={mode === 'environment' && envCleanedImage && !loadingState ? handleRevertOriginal : undefined}
              />
            )}
            <div className={mode === 'generator' ? 'col-span-2 flex justify-center items-center' : ''}>
              <div className={mode === 'generator' ? 'w-1/2 h-full' : 'w-full h-full'}>
                {mode === 'generator' && isHandTracking && modelFileUrl ? (
                    <HandTrackingView
                        modelUrl={modelFileUrl}
                        onClose={() => setIsHandTracking(false)}
                    />
                ) : mode === 'generator' && modelFileUrl ? (
                    <ThreeDViewer 
                        modelUrl={modelFileUrl} 
                        onClose={handleClose3DViewer}
                        onCapture={handle3DSnapshot}
                    />
                ) : (
                    <ImageDisplay
                    label={mode === 'environment' ? "Transformed" : (mode === 'object' ? "Extracted Object" : "Generated Object")}
                    image={outputImage}
                    maskImage={mode === 'environment' ? maskImage : null}
                    loadingMessage={getOutputPanelLoadingMessage()}
                    placeholder={
                        mode === 'environment' ? <EditedImagePlaceholder /> : 
                        mode === 'object' ? <ExtractedObjectPlaceholder /> : 
                        <GeneratedObjectPlaceholder />
                    }
                    onDownload={mode === 'environment' ? (editedImage ? handleDownload : undefined) : (outputImage ? handleDownloadExtractedObject : undefined)}
                    onAddToObs={isObsConnected ? () => handleAddToObs(outputImage) : undefined}
                    onEditSelection={mode === 'environment' && editedImage ? () => setIsMasking(true) : undefined}
                    onRegenerate={mode === 'environment' && (envCleanedImage || originalImage) && lastEnvPrompt && !loadingState ? handleRegenerate : undefined}
                    onRemoveBackground={canShowRemoveBackground ? handleRemoveBackground : undefined}
                    aspectRatio={mode === 'environment' ? editedImageAspectRatio : 1}
                    onNewObject={(mode === 'generator') && outputImage ? handleNewObjectGeneration : undefined}
                    onUndo={mode === 'environment' ? handleEnvUndo : (mode === 'object' ? handleObjectUndo : handleGeneratorUndo)}
                    onRedo={mode === 'environment' ? handleEnvRedo : (mode === 'object' ? handleObjectRedo : handleGeneratorRedo)}
                    canUndo={mode === 'environment' ? envHistoryIndex > 0 : (mode === 'object' ? objectHistoryIndex > 0 : generatorHistoryIndex > 0)}
                    canRedo={mode === 'environment' ? envHistoryIndex < envHistory.length - 1 : (mode === 'object' ? objectHistoryIndex < objectHistory.length - 1 : generatorHistoryIndex < generatorHistory.length - 1)}
                    suggestions={mode === 'environment' ? refinementSuggestions : objectSuggestions}
                    isGeneratingSuggestions={mode === 'environment' ? isGeneratingSuggestions : isGeneratingObjectSuggestions}
                    onSuggestionSelect={mode === 'environment' ? setRefinementPrompt : setPrompt}
                    />
                )}
              </div>
            </div>
          </div>

          {/* Controls Sidebar */}
          <div className="w-[450px] flex-shrink-0 flex flex-col gap-4">
            <div className="flex-grow overflow-y-auto pr-2">
              <ControlPanel 
                mode={mode}
                onGenerate={handlePrimaryAction}
                isLoading={!!loadingState}
                onImageSelect={handleImageSelect}
                onScreenCapture={handleStartCapture}
                onWebcamCapture={handleStartWebcamCapture}
                originalImage={originalImage}
                editedImage={editedImage}
                displayedObjectImage={controlPanelObjectImage}
                onStartComposition={handleStartComposition}
                prompt={prompt}
                setPrompt={setPrompt}
                maskImage={maskImage}
                onClearMask={() => setMaskImage(null)}
                styleImage={styleImage}
                onStyleImageSelect={handleStyleImageSelect}
                promptHistory={promptHistory}
                onRefine={handleRefinement}
                refinementPrompt={refinementPrompt}
                setRefinementPrompt={setRefinementPrompt}
                fidelity={fidelity}
                onFidelityChange={setFidelity}
                onApplyFidelity={handleApplyFidelity}
                error={error}
                setError={setError}
                setPasteTarget={setPasteTarget}
                onModelSelect={handleModelSelect}
                has3DModel={!!modelFileUrl}
                onStartHandTracking={handleStartHandTracking}
              />
            </div>
            <ObsControlTray
                isExpanded={isObsTrayExpanded}
                onToggle={() => setIsObsTrayExpanded(!isObsTrayExpanded)}
                isConnected={isObsConnected}
                isConnecting={isObsConnecting}
                error={obsError}
                sceneItems={obsSceneItems}
                onConnect={handleObsConnect}
                onDisconnect={handleObsDisconnect}
                onToggleVisibility={handleToggleObsItemVisibility}
                onRemoveItem={handleRemoveObsItem}
                objectScale={obsObjectScale}
                onObjectScaleChange={setObsObjectScale}
            />
          </div>
        </main>
    </div>
  );
}

export default App;
