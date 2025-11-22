
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { Spinner } from './Spinner';
import { TrashIcon, MaximizeIcon, MinimizeIcon, RefreshIcon } from './icons';

interface HandTrackingViewProps {
  modelUrl: string;
  onClose: () => void;
}

export const HandTrackingView: React.FC<HandTrackingViewProps> = ({ modelUrl, onClose }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const debugMarkerRef = useRef<HTMLDivElement>(null);
  const debugMarker2Ref = useRef<HTMLDivElement>(null); 
  const isMounted = useRef(true);
  
  const [isLoading, setIsLoading] = useState(true);
  const [status, setStatus] = useState('Initializing AR...');
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  const trackingStateRef = useRef<'none' | 'one-hand' | 'two-hands'>('none');
  const [trackingStateUI, setTrackingStateUI] = useState<'none' | 'one-hand' | 'two-hands'>('none');
  
  const requestRef = useRef<number>(0);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  
  const targetScaleRef = useRef<number>(1);
  const targetQuaternionRef = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const targetPositionRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const baseScaleRef = useRef<number>(1); 
  
  const pinchStartDistRef = useRef<number>(0);
  const pinchStartScaleRef = useRef<number>(1);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;

    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message} (${err.name})`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  const handleReset = () => {
      if (modelGroupRef.current) {
          targetScaleRef.current = baseScaleRef.current;
          targetPositionRef.current.set(0, 0, 0);
          targetQuaternionRef.current.identity();
          modelGroupRef.current.position.set(0, 0, 0);
          modelGroupRef.current.quaternion.identity();
          modelGroupRef.current.scale.setScalar(baseScaleRef.current);
      }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    isMounted.current = true;
    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let renderer: THREE.WebGLRenderer;
    let modelGroup: THREE.Group;
    let resizeObserver: ResizeObserver | null = null;

    const init = async () => {
      if (!containerRef.current || !videoRef.current) return;

      setStatus('Accessing camera...');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { 
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user' 
            } 
        });
        
        if (!isMounted.current) {
            stream.getTracks().forEach(t => t.stop());
            return;
        }
        
        if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await new Promise<void>((resolve) => {
                if (!videoRef.current) return;
                videoRef.current.onloadedmetadata = () => {
                    if (videoRef.current && isMounted.current) {
                        videoRef.current.play().catch(e => console.error("Play failed", e));
                    }
                    resolve();
                };
            });
        }
      } catch (err) {
        if (isMounted.current) {
            setStatus('Camera failed. Please allow access.');
            console.error(err);
        }
        return;
      }

      if (!isMounted.current) return;

      setStatus('Loading AI Model...');
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm"
      );
      
      if (!isMounted.current) return;

      const handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 2, 
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      handLandmarkerRef.current = handLandmarker;

      if (!isMounted.current || !containerRef.current) return;

      setStatus('Building 3D Scene...');
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;

      scene = new THREE.Scene();
      sceneRef.current = scene;
      
      camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
      camera.position.set(0, 0, 10); 
      camera.updateMatrixWorld(); // Ensure matrices are ready
      cameraRef.current = camera;

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(window.devicePixelRatio);
      
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.top = '0';
      renderer.domElement.style.left = '0';
      renderer.domElement.style.zIndex = '10'; 
      
      if (containerRef.current) {
        containerRef.current.appendChild(renderer.domElement);
      }
      rendererRef.current = renderer;

      const ambientLight = new THREE.AmbientLight(0xffffff, 2.0);
      scene.add(ambientLight);
      const dirLight = new THREE.DirectionalLight(0xffffff, 3.0);
      dirLight.position.set(5, 10, 7);
      scene.add(dirLight);
      const backLight = new THREE.DirectionalLight(0xffffff, 1.0);
      backLight.position.set(-5, 5, -5);
      scene.add(backLight);

      setStatus('Loading Model...');
      const loader = new GLTFLoader();
      loader.load(modelUrl, (gltf) => {
        if (!isMounted.current) return;
        const rawModel = gltf.scene;
        
        rawModel.updateMatrixWorld(true);
        
        const box = new THREE.Box3().setFromObject(rawModel);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        
        modelGroup = new THREE.Group();
        modelGroup.add(rawModel);
        rawModel.position.sub(center); 
        
        const maxDim = Math.max(size.x, size.y, size.z);
        
        // Reduced initial scale for safety
        const targetSize = 1.5; 
        let initialScale = 1;
        if (maxDim > 0) {
           initialScale = targetSize / maxDim;
        }
        
        modelGroup.scale.setScalar(initialScale);
        baseScaleRef.current = initialScale;
        targetScaleRef.current = initialScale;

        modelGroup.visible = false; 
        scene.add(modelGroup);
        modelGroupRef.current = modelGroup;
        setIsLoading(false);
        
        animate();
      }, undefined, (err) => {
          console.error("Failed to load GLTF", err);
          if (isMounted.current) setStatus("Failed to load 3D model. check console.");
      });
      
      // Setup resize observer after renderer is created
      const handleResize = () => {
        if (!containerRef.current || !cameraRef.current || !rendererRef.current) return;
        const newWidth = containerRef.current.clientWidth;
        const newHeight = containerRef.current.clientHeight;
        cameraRef.current.aspect = newWidth / newHeight;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(newWidth, newHeight);
      };
      
      if (containerRef.current) {
        resizeObserver = new ResizeObserver(() => handleResize());
        resizeObserver.observe(containerRef.current);
      }
    };

    let lastVideoTime = -1;

    const getProjected3DPos = (
        landmark: { x: number, y: number }, 
        video: HTMLVideoElement, 
        container: HTMLDivElement,
        camera: THREE.Camera
    ) => {
        const videoW = video.videoWidth || 1;
        const videoH = video.videoHeight || 1;
        const screenW = container.clientWidth || 1;
        const screenH = container.clientHeight || 1;

        const videoAspect = videoW / videoH;
        const screenAspect = screenW / screenH;

        const mirroredX = 1 - landmark.x;
        const rawY = landmark.y;
        
        let screenX = 0;
        let screenY = 0;

        if (screenAspect > videoAspect) {
            const scale = screenW / videoW;
            const renderedHeight = videoH * scale;
            const offsetY = (screenH - renderedHeight) / 2;

            screenX = mirroredX * screenW;
            screenY = rawY * renderedHeight + offsetY;
        } else {
            const scale = screenH / videoH;
            const renderedWidth = videoW * scale;
            const offsetX = (screenW - renderedWidth) / 2;

            screenX = mirroredX * renderedWidth + offsetX;
            screenY = rawY * screenH;
        }

        const ndcX = (screenX / screenW) * 2 - 1;
        const ndcY = -(screenY / screenH) * 2 + 1;

        const vector = new THREE.Vector3(ndcX, ndcY, 0.5);
        vector.unproject(camera);
        
        const dir = vector.sub(camera.position).normalize();
        const distance = -camera.position.z / dir.z;
        const pos = camera.position.clone().add(dir.multiplyScalar(distance));

        return { pos3D: pos, screenX, screenY };
    };

    const animate = () => {
      if (!isMounted.current) return;
      requestRef.current = requestAnimationFrame(animate);

      if (!handLandmarkerRef.current || !videoRef.current || !modelGroupRef.current || !cameraRef.current || !rendererRef.current || !containerRef.current) return;

      const video = videoRef.current;
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;
      
      if (video.width !== video.videoWidth) video.width = video.videoWidth;
      if (video.height !== video.videoHeight) video.height = video.videoHeight;

      const camera = cameraRef.current;
      const modelGroup = modelGroupRef.current;
      const renderer = rendererRef.current;
      const container = containerRef.current;
      
      const videoAspect = video.videoWidth / video.videoHeight;
      const startTimeMs = performance.now();

      try {
        if (video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const detections = handLandmarkerRef.current.detectForVideo(video, startTimeMs);
    
            const numHands = detections.landmarks.length;

            if (numHands > 0) {
                if (numHands === 1) {
                    if (trackingStateRef.current !== 'one-hand') {
                        trackingStateRef.current = 'one-hand';
                        setTrackingStateUI('one-hand');
                        pinchStartDistRef.current = 0;
                    }

                    const landmarks = detections.landmarks[0];
                    const anchor = landmarks[9]; 
                    
                    const { pos3D: p1, screenX: sX1, screenY: sY1 } = getProjected3DPos(anchor, video, container, camera);

                    targetPositionRef.current.copy(p1);
                    
                    // --- Improved 3D Rotation Logic ---
                    const toVec = (l: any) => new THREE.Vector3((1 - l.x) * videoAspect, -l.y, -l.z * videoAspect);
                    
                    const pWrist = toVec(landmarks[0]);
                    const pIndex = toVec(landmarks[5]);
                    const pMiddle = toVec(landmarks[9]);
                    const pPinky = toVec(landmarks[17]);

                    // Up (Y): Wrist to Middle
                    const yAxis = new THREE.Vector3().subVectors(pMiddle, pWrist).normalize();

                    // Right (X): Pinky to Index
                    const xAxis = new THREE.Vector3().subVectors(pPinky, pIndex).normalize();

                    // Forward (Z): Cross X and Y
                    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();

                    // Re-orthogonalize X
                    xAxis.crossVectors(yAxis, zAxis).normalize();
                    
                    // Ensure we don't have NaN vectors if points are degenerate
                    if (!isNaN(xAxis.x) && !isNaN(yAxis.x) && !isNaN(zAxis.x)) {
                        const matrix = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
                        const q = new THREE.Quaternion().setFromRotationMatrix(matrix);
                        targetQuaternionRef.current.copy(q);
                    }
                    
                    if (debugMarkerRef.current) {
                        debugMarkerRef.current.style.transform = `translate(${sX1}px, ${sY1}px)`;
                        debugMarkerRef.current.style.opacity = '1';
                        debugMarkerRef.current.style.borderColor = '#a3e635'; 
                    }
                    if (debugMarker2Ref.current) {
                        debugMarker2Ref.current.style.opacity = '0';
                    }

                } else if (numHands >= 2) {
                    const h1 = detections.landmarks[0][9];
                    const h2 = detections.landmarks[1][9];

                    const { pos3D: p1, screenX: sX1, screenY: sY1 } = getProjected3DPos(h1, video, container, camera);
                    const { pos3D: p2, screenX: sX2, screenY: sY2 } = getProjected3DPos(h2, video, container, camera);

                    const [leftP, rightP] = p1.x < p2.x ? [p1, p2] : [p2, p1];

                    const dist = leftP.distanceTo(rightP);
                    const PINCH_ACTIVATION_THRESHOLD = 0.2; 

                    if (trackingStateRef.current !== 'two-hands') {
                        if (dist > PINCH_ACTIVATION_THRESHOLD) {
                            trackingStateRef.current = 'two-hands';
                            setTrackingStateUI('two-hands');
                            
                            pinchStartDistRef.current = dist;
                            pinchStartScaleRef.current = targetScaleRef.current; 
                        }
                    }

                    const mid = new THREE.Vector3().addVectors(leftP, rightP).multiplyScalar(0.5);
                    targetPositionRef.current.copy(mid);

                    const angle = Math.atan2(rightP.y - leftP.y, rightP.x - leftP.x);
                    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), angle);
                    targetQuaternionRef.current.copy(q);

                    if (trackingStateRef.current === 'two-hands') {
                        if (pinchStartDistRef.current > 0.01) { 
                            const scaleMultiplier = dist / pinchStartDistRef.current;
                            const newScale = pinchStartScaleRef.current * scaleMultiplier;
                            // Clamp scale
                            targetScaleRef.current = Math.max(baseScaleRef.current * 0.2, Math.min(baseScaleRef.current * 8.0, newScale));
                        }

                        if (debugMarkerRef.current) {
                            debugMarkerRef.current.style.transform = `translate(${sX1}px, ${sY1}px)`;
                            debugMarkerRef.current.style.opacity = '1';
                            debugMarkerRef.current.style.borderColor = '#f0abfc'; 
                        }
                        if (debugMarker2Ref.current) {
                            debugMarker2Ref.current.style.transform = `translate(${sX2}px, ${sY2}px)`;
                            debugMarker2Ref.current.style.opacity = '1';
                            debugMarker2Ref.current.style.borderColor = '#f0abfc';
                        }
                    } else {
                         if (debugMarkerRef.current) {
                            debugMarkerRef.current.style.transform = `translate(${sX1}px, ${sY1}px)`;
                            debugMarkerRef.current.style.opacity = '0.3';
                        }
                        if (debugMarker2Ref.current) {
                            debugMarker2Ref.current.style.transform = `translate(${sX2}px, ${sY2}px)`;
                            debugMarker2Ref.current.style.opacity = '0.3';
                        }
                    }
                }

                const lerpFactor = 0.1; 
                modelGroup.position.lerp(targetPositionRef.current, lerpFactor);
                modelGroup.quaternion.slerp(targetQuaternionRef.current, lerpFactor);

                const currentScale = modelGroup.scale.x; 
                const newScale = currentScale + (targetScaleRef.current - currentScale) * lerpFactor;
                modelGroup.scale.setScalar(newScale);

                modelGroup.visible = true;
            } else {
                if (trackingStateRef.current !== 'none') {
                    trackingStateRef.current = 'none';
                    setTrackingStateUI('none');
                }
                modelGroup.visible = false;
                if (debugMarkerRef.current) debugMarkerRef.current.style.opacity = '0';
                if (debugMarker2Ref.current) debugMarker2Ref.current.style.opacity = '0';
            }
          }
      } catch (e) {
        console.warn("Tracking error:", e);
      }

      renderer.render(scene, camera);
    };

    init().catch(err => {
        console.error(err);
        if(isMounted.current) setStatus("Failed to start AR: " + (err instanceof Error ? err.message : String(err)));
    });

    return () => {
      isMounted.current = false;
      if (resizeObserver) resizeObserver.disconnect();
      cancelAnimationFrame(requestRef.current);
      if (videoRef.current && videoRef.current.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      }
      if (handLandmarkerRef.current) {
        handLandmarkerRef.current.close();
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current.forceContextLoss();
      }
      if (containerRef.current && rendererRef.current && rendererRef.current.domElement.parentNode === containerRef.current) {
        containerRef.current.removeChild(rendererRef.current.domElement);
      }
      // Safe Scene Cleanup
      if (sceneRef.current) {
          sceneRef.current.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                  (obj as THREE.Mesh).geometry.dispose();
                  const mat = (obj as THREE.Mesh).material;
                  if (Array.isArray(mat)) mat.forEach(m => m.dispose());
                  else mat.dispose();
              }
          });
      }
    };
  }, [modelUrl]);

  return (
    <div ref={containerRef} className="fixed inset-0 z-[100] bg-black overflow-hidden flex items-center justify-center">
       <video 
         ref={videoRef}
         className="absolute inset-0 w-full h-full object-cover transform scale-x-[-1]"
         playsInline
         muted
         autoPlay
       />

       <div 
         ref={debugMarkerRef}
         className="absolute top-0 left-0 w-8 h-8 border-2 rounded-full pointer-events-none transition-opacity duration-100 -translate-x-1/2 -translate-y-1/2 z-40 shadow-[0_0_10px_rgba(255,255,255,0.5)]"
         style={{ opacity: 0, willChange: 'transform' }}
       />
       <div 
         ref={debugMarker2Ref}
         className="absolute top-0 left-0 w-8 h-8 border-2 rounded-full pointer-events-none transition-opacity duration-100 -translate-x-1/2 -translate-y-1/2 z-40 shadow-[0_0_10px_rgba(255,255,255,0.5)]"
         style={{ opacity: 0, willChange: 'transform' }}
       />
       
       {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-50 backdrop-blur-sm">
          <Spinner />
          <p className="mt-4 text-lime-400 font-mono text-sm animate-pulse">{status}</p>
        </div>
       )}

       <div className="absolute top-4 left-4 z-50 flex items-center gap-3">
           <div className={`px-3 py-1 rounded-full border transition-all duration-300 ${trackingStateUI !== 'none' ? 'bg-lime-500/20 border-lime-500 text-lime-400' : 'bg-red-500/20 border-red-500 text-red-400'} backdrop-blur-md`}>
               <p className="text-xs font-bold flex items-center gap-2">
                   <span className={`w-2 h-2 rounded-full ${trackingStateUI !== 'none' ? 'bg-lime-400 animate-pulse' : 'bg-red-400'}`}></span>
                   {trackingStateUI === 'two-hands' ? "Zoom Mode (2 Hands)" : trackingStateUI === 'one-hand' ? "Rotation Mode (1 Hand)" : "Searching..."}
               </p>
           </div>
           <button 
              onClick={toggleFullscreen}
              className="p-2 bg-zinc-800/80 hover:bg-zinc-700/80 text-white rounded-full backdrop-blur-md transition-colors border border-white/10"
              title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
           >
               {isFullscreen ? <MinimizeIcon className="w-4 h-4" /> : <MaximizeIcon className="w-4 h-4" />}
           </button>
           <button 
              onClick={handleReset}
              className="p-2 bg-zinc-800/80 hover:bg-zinc-700/80 text-white rounded-full backdrop-blur-md transition-colors border border-white/10"
              title="Reset Model Position & Scale"
           >
               <RefreshIcon className="w-4 h-4" />
           </button>
       </div>

       <button 
            onClick={onClose} 
            className="absolute top-4 right-4 p-3 bg-red-500/80 hover:bg-red-600 text-white rounded-full backdrop-blur-md transition-colors z-50 shadow-lg"
            title="Close AR Mode"
        >
            <TrashIcon className="w-6 h-6" />
        </button>
       
       {!isLoading && (
         <div className="absolute bottom-10 left-0 right-0 text-center pointer-events-none z-50">
            <div className="inline-block bg-black/60 backdrop-blur-md px-6 py-3 rounded-2xl border border-white/10 shadow-xl">
                <p className="text-white font-medium text-base">
                    {trackingStateUI === 'two-hands' 
                        ? "Pinch apart to zoom, rotate to spin" 
                        : trackingStateUI === 'one-hand' 
                            ? "Tilt wrist to rotate object in 3D" 
                            : "Show your hand to control the object"}
                </p>
            </div>
         </div>
       )}
    </div>
  );
};
