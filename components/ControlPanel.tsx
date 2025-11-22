
import React, { useState } from 'react';
import type { ImageFile } from '../types';
import { SparklesIcon, UploadIcon, CameraIcon, VideoIcon, BrushIcon, PhotoIcon, LayersIcon, AnchorIcon, ChevronDownIcon, DiceIcon, SketchfabIcon, LibraryIcon } from './icons';
import { PromptSuggestions } from './PromptSuggestions';
import { SketchfabBrowser } from './SketchfabBrowser';
import { LibraryBrowser } from './LibraryBrowser';
import { saveAssetToLibrary } from '../services/libraryService';

interface ControlPanelProps {
  mode: 'environment' | 'object' | 'generator';
  onGenerate: (prompt: string) => void;
  isLoading: boolean;
  onImageSelect: (image: ImageFile | null) => void;
  onScreenCapture: () => void;
  onWebcamCapture: () => void;
  originalImage: ImageFile | null;
  editedImage: ImageFile | null;
  displayedObjectImage: ImageFile | null;
  onStartComposition: () => void;
  prompt: string;
  setPrompt: (prompt: string) => void;
  maskImage: ImageFile | null;
  onClearMask: () => void;
  styleImage: ImageFile | null;
  onStyleImageSelect: (image: ImageFile | null) => void;
  promptHistory: string[];
  // Refinement Props
  onRefine: (prompt: string) => void;
  refinementPrompt: string;
  setRefinementPrompt: (prompt: string) => void;
  fidelity: number;
  onFidelityChange: (value: number) => void;
  onApplyFidelity: () => void;
  // Error Props
  error: string | null;
  setError: (error: string | null) => void;
  setPasteTarget: (target: 'original' | 'style') => void;
  // 3D Props
  onModelSelect?: (file: File) => void;
  has3DModel?: boolean;
  onStartHandTracking?: () => void;
}

const dataURLtoBlob = (dataurl: string): Blob | null => {
    if (!dataurl.includes(',')) return null;
    const parts = dataurl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    if (!mimeMatch) return null;
    const mime = mimeMatch[1];
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  mode,
  onGenerate, 
  isLoading, 
  onImageSelect,
  onScreenCapture,
  onWebcamCapture,
  originalImage,
  editedImage,
  displayedObjectImage,
  onStartComposition,
  prompt,
  setPrompt,
  maskImage,
  onClearMask,
  styleImage,
  onStyleImageSelect,
  promptHistory,
  onRefine,
  refinementPrompt,
  setRefinementPrompt,
  fidelity,
  onFidelityChange,
  onApplyFidelity,
  error,
  setError,
  setPasteTarget,
  onModelSelect,
  has3DModel,
  onStartHandTracking,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const styleFileInputRef = React.useRef<HTMLInputElement>(null);
  const [isDraggingOver, setIsDraggingOver] = React.useState(false);
  const [isDraggingOverStyle, setIsDraggingOverStyle] = React.useState(false);
  const [generatorSourceTab, setGeneratorSourceTab] = useState<'upload' | 'sketchfab' | 'library'>('upload');
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      handleFile(file);
    }
    event.target.value = ''; // Reset file input
  };

  const handleFile = (file: File) => {
    // Handle 3D Models
    if (file.name.endsWith('.glb') || file.name.endsWith('.gltf')) {
        if (mode === 'generator' && onModelSelect) {
            onModelSelect(file);
            
            // Auto-save to Library
            saveAssetToLibrary(file, null, 'model').catch(err => console.error("Auto-save failed", err));

            setError(null);
            return;
        } else {
             setError('Switch to "Generator" mode to view 3D models.');
             return;
        }
    }

    // Handle Images
    if (!file.type.startsWith('image/')) {
        setError('Please select an image file or a .glb 3D model.');
        return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
        const base64 = reader.result as string;
        const newImage = {
            base64,
            mimeType: file.type,
            name: file.name,
        };
        onImageSelect(newImage);

        // Auto-save image to library if in Generator mode
        if (mode === 'generator') {
             const thumbnailBlob = dataURLtoBlob(base64);
             // Pass null for optional thumbnailUrl
             saveAssetToLibrary(file, thumbnailBlob, 'image').catch(err => console.error("Auto-save failed", err));
        }

        setError(null);
    };
    reader.readAsDataURL(file);
  }

  const handleStyleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setError('Please select an image file for the style reference.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const newImage = {
          base64: reader.result as string,
          mimeType: file.type,
          name: file.name,
        };
        onStyleImageSelect(newImage);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
    event.target.value = ''; 
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
        handleFile(file);
    }
  };

  const handleStyleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOverStyle(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setError('Please select an image file for the style reference.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const newImage = { base64: reader.result as string, mimeType: file.type, name: file.name };
        onStyleImageSelect(newImage);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>, area: 'original' | 'style') => {
    event.preventDefault();
    event.stopPropagation();
    if (area === 'original') setIsDraggingOver(true);
    else setIsDraggingOverStyle(true);
  };
  
  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>, area: 'original' | 'style') => {
    event.preventDefault();
    event.stopPropagation();
    if (area === 'original') setIsDraggingOver(false);
    else setIsDraggingOverStyle(false);
  };

  const handleGenerateClick = () => {
    if (mode === 'environment' && !originalImage) {
      setError('Please provide an image first.');
      return;
    }
     if (mode === 'environment' && !prompt.trim() && !styleImage) {
      setError('Please describe the theme you want or provide a style image.');
      return;
    }
     if (mode === 'object' && !displayedObjectImage) {
      setError('An object must be extracted before it can be reimagined.');
      return;
    }
    if (mode === 'object' && !prompt.trim()) {
      setError('Please describe how you want to reimagine the object.');
      return;
    }
     if (mode === 'generator' && !prompt.trim()) {
        setError('Please describe the object you want to generate.');
        return;
    }
    setError(null);
    onGenerate(prompt);
  };
  
  const getButtonText = () => {
    if (isDownloadingModel) return 'Downloading Model...';
    if (isLoading) return 'Processing...';
    if (mode === 'generator') {
      return displayedObjectImage ? 'Reimagine Object' : 'Generate Object';
    }
    if (mode === 'object') {
      return displayedObjectImage ? 'Reimagine Object' : 'Extract Object';
    }
    if (maskImage) return 'Apply Selective Edit';
    return 'Change Environment';
  };
  
  const getPlaceholderText = () => {
    if (mode === 'generator') {
      return displayedObjectImage
        ? "Describe a new style, e.g., 'made of wood', 'steampunk design'"
        : "Describe an object to generate...";
    }
    if (mode === 'object') {
      return displayedObjectImage 
        ? "Describe a new style, e.g., 'made of gold', 'carved from ice'"
        : "(Optional) Describe the object for a more accurate extraction.";
    }
    if (maskImage) {
      return "Describe changes for the selected area...";
    }
    return "Describe a theme, or upload a style image...";
  };

  const getPromptLabel = () => {
    if (mode === 'generator') {
      return displayedObjectImage ? "Reimagine Style" : "Object Description";
    }
    if (mode === 'object') {
      return displayedObjectImage ? "Reimagine Style" : "Object Hint (Optional)";
    }
    if (maskImage) {
      return "Selective Edit Prompt";
    }
    return "Theme Description";
  }

  const isButtonDisabled = () => {
    if (isLoading || isDownloadingModel) return true;
    if (mode === 'environment') {
      return !originalImage || (!prompt.trim() && !styleImage);
    }
    if (mode === 'object') {
      if (!originalImage) return true;
      if (displayedObjectImage && !prompt.trim()) return true;
      return false;
    }
    if (mode === 'generator') {
      if (displayedObjectImage && !prompt.trim()) return true;
      if (!displayedObjectImage && !prompt.trim()) return true;
      return false;
    }
    return false;
  };
  
  const handleRefineClick = () => {
    if (!refinementPrompt.trim()) {
      setError('Please describe your refinement.');
      return;
    }
    setError(null);
    onRefine(refinementPrompt);
    setRefinementPrompt('');
  };

  const canPlaceObject = (mode === 'object' || mode === 'generator') && displayedObjectImage && editedImage;
  const fidelityLabel = fidelity > 80 ? 'Very High' : fidelity > 60 ? 'High' : fidelity > 40 ? 'Balanced' : fidelity > 20 ? 'Creative' : 'Very Creative';

  const Section: React.FC<{title: string, children: React.ReactNode, defaultOpen?: boolean}> = ({ title, children, defaultOpen = true }) => {
    const [isOpen, setIsOpen] = React.useState(defaultOpen);
    return (
        <div className="bg-black/10 rounded-xl border border-white/5">
            <button 
                className="w-full flex justify-between items-center p-3 text-left"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
            >
                <h3 className="font-semibold text-gray-200">{title}</h3>
                <ChevronDownIcon className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            <div className={`transition-all duration-300 ease-in-out overflow-hidden ${isOpen ? 'max-h-[2000px]' : 'max-h-0'}`}>
                <div className="p-3 pt-0 flex flex-col gap-4">
                    {children}
                </div>
            </div>
        </div>
    );
  };

  return (
    <div className="bg-zinc-900/40 backdrop-blur-xl p-4 rounded-2xl shadow-lg border border-white/10 flex flex-col gap-4">
      {mode === 'environment' && <PromptSuggestions onSelect={setPrompt} />}
      
      {/* Main Prompt Section */}
      {mode !== 'generator' || !displayedObjectImage ? (
        <div className="flex flex-col gap-2">
            <label htmlFor="prompt-input" className="text-sm font-medium text-gray-400 px-1 flex justify-between">
                <span>{ getPromptLabel() }</span>
            </label>
            <textarea
              id="prompt-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={getPlaceholderText()}
              className="w-full bg-zinc-800/50 border border-white/10 rounded-xl p-3 text-gray-100 placeholder-gray-400 focus:ring-2 focus:ring-lime-400 focus:border-lime-400 transition-all duration-200 resize-none shadow-inner"
              rows={4}
            />
        </div>
      ) : (
         // If reimaging an object in generator mode, still show prompt
         <div className="flex flex-col gap-2">
            <label htmlFor="prompt-input" className="text-sm font-medium text-gray-400 px-1 flex justify-between">
                <span>Reimagine Style</span>
            </label>
            <textarea
              id="prompt-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe a new style..."
              className="w-full bg-zinc-800/50 border border-white/10 rounded-xl p-3 text-gray-100 placeholder-gray-400 focus:ring-2 focus:ring-lime-400 focus:border-lime-400 transition-all duration-200 resize-none shadow-inner"
              rows={2}
            />
        </div>
      )}
      
      {/* Input Section */}
      <Section title={mode === 'generator' ? "Source" : "Image Source"}>
          {mode === 'generator' && (
              <div className="flex p-1 bg-zinc-900/80 rounded-lg mb-3 gap-1 border border-white/5">
                  <button
                      className={`flex-1 py-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${generatorSourceTab === 'upload' ? 'bg-zinc-700 text-white shadow-md ring-1 ring-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                      onClick={() => setGeneratorSourceTab('upload')}
                  >
                      <UploadIcon className="w-3.5 h-3.5" /> Upload
                  </button>
                  <button
                      className={`flex-1 py-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${generatorSourceTab === 'sketchfab' ? 'bg-blue-600/90 text-white shadow-md ring-1 ring-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                      onClick={() => setGeneratorSourceTab('sketchfab')}
                  >
                      <SketchfabIcon className="w-3.5 h-3.5" /> Sketchfab
                  </button>
                  <button
                      className={`flex-1 py-2 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${generatorSourceTab === 'library' ? 'bg-lime-600/90 text-white shadow-md ring-1 ring-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                      onClick={() => setGeneratorSourceTab('library')}
                  >
                      <LibraryIcon className="w-3.5 h-3.5" /> Library
                  </button>
              </div>
          )}

          {mode === 'generator' && generatorSourceTab === 'sketchfab' ? (
              <SketchfabBrowser 
                onModelSelect={(file) => {
                    if (onModelSelect) onModelSelect(file);
                    setGeneratorSourceTab('upload');
                }}
                onLoadingChange={setIsDownloadingModel}
                onError={setError}
              />
          ) : mode === 'generator' && generatorSourceTab === 'library' ? (
              <LibraryBrowser 
                onAssetSelect={(file) => {
                    if (onModelSelect) onModelSelect(file);
                    setGeneratorSourceTab('upload');
                }}
                onError={setError}
              />
          ) : (
            <div 
              tabIndex={0}
              className={`w-full h-full min-h-[100px] border-2 border-dashed rounded-xl flex items-center justify-center text-gray-400 transition-all duration-300 cursor-pointer p-4 group ${isDraggingOver ? 'border-lime-500/70 bg-lime-500/10' : 'border-gray-600 bg-black/20 hover:border-lime-500/50 hover:bg-lime-900/20'} focus:outline-none focus:ring-2 focus:ring-lime-400`}
              onClick={() => fileInputRef.current?.click()}
              onFocus={() => setPasteTarget('original')}
              onMouseEnter={() => setPasteTarget('original')}
              onDragEnter={(e) => handleDragEnter(e, 'original')}
              onDragLeave={(e) => handleDragLeave(e, 'original')}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
                accept={mode === 'generator' ? "image/*,.glb,.gltf" : "image/*"}
              />
              <div className="text-center">
                <UploadIcon className="w-8 h-8 mx-auto mb-2 text-zinc-500 group-hover:text-lime-400 transition-colors" />
                <p className="font-semibold text-sm text-gray-300">Drop {mode === 'generator' ? 'Image or .GLB' : 'Image'}</p>
                <p className="text-xs text-gray-500 mt-1"><span className="text-lime-400 hover:underline">browse</span> or paste</p>
              </div>
            </div>
          )}
          
          {mode !== 'generator' && (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={onScreenCapture} disabled={isLoading} className="w-full flex items-center justify-center gap-2 bg-zinc-700/50 hover:bg-zinc-700/80 border border-white/10 text-gray-200 font-bold py-2 px-4 rounded-lg transition-all">
                <CameraIcon className="w-5 h-5" /> Screen
              </button>
              <button onClick={onWebcamCapture} disabled={isLoading} className="w-full flex items-center justify-center gap-2 bg-zinc-700/50 hover:bg-zinc-700/80 border border-white/10 text-gray-200 font-bold py-2 px-4 rounded-lg transition-all">
                <VideoIcon className="w-5 h-5" /> Webcam
              </button>
            </div>
          )}

          {mode === 'environment' && (
            <div>
              {styleImage ? (
                <div className="relative group mt-3">
                    <div className="absolute -top-2 left-2 bg-zinc-800/80 backdrop-blur-sm px-2 py-0.5 rounded-full text-xs text-gray-300 border border-white/10 z-10">Style Image</div>
                    <img src={styleImage.base64} alt="Style preview" className="w-full h-24 object-cover rounded-xl border-2 border-lime-500/60" />
                    <button onClick={() => onStyleImageSelect(null)} className="absolute top-2 right-2 p-1.5 bg-black/50 hover:bg-red-500/80 backdrop-blur-sm rounded-full text-white transition-all opacity-0 group-hover:opacity-100" aria-label="Remove style image">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>
              ) : (
                <div 
                    tabIndex={0}
                    className={`w-full h-full min-h-[60px] mt-3 border-2 border-dashed rounded-xl flex items-center justify-center text-gray-400 transition-all duration-300 cursor-pointer p-3 group ${isDraggingOverStyle ? 'border-lime-500/70 bg-lime-500/10' : 'border-gray-600 bg-black/20 hover:border-lime-500/50 hover:bg-lime-900/20'} focus:outline-none focus:ring-2 focus:ring-lime-400`}
                    onClick={() => styleFileInputRef.current?.click()}
                    onFocus={() => setPasteTarget('style')}
                    onMouseEnter={() => setPasteTarget('style')}
                    onDragEnter={(e) => handleDragEnter(e, 'style')}
                    onDragLeave={(e) => handleDragLeave(e, 'style')}
                    onDragOver={handleDragOver}
                    onDrop={handleStyleDrop}
                >
                    <input type="file" ref={styleFileInputRef} onChange={handleStyleFileChange} className="hidden" accept="image/*" />
                    <div className="text-center flex items-center gap-3">
                        <PhotoIcon className="w-5 h-5 text-zinc-500 group-hover:text-lime-400 transition-colors" />
                        <div className="text-left">
                            <p className="font-semibold text-xs text-gray-300">Upload Style Reference</p>
                            <p className="text-[10px] text-gray-500">Optional styling guide</p>
                        </div>
                    </div>
                </div>
              )}
            </div>
          )}
        </Section>

      {maskImage && mode === 'environment' && (
        <div className="flex justify-center items-center gap-2 bg-lime-900/40 p-2 rounded-md border border-lime-700/50">
            <BrushIcon className="w-4 h-4 text-lime-300" />
            <p className="text-lime-300 text-xs font-medium">Selective Edit mode is active.</p>
            <button onClick={onClearMask} className="ml-auto text-gray-300 hover:text-gray-100 text-xs font-semibold underline">Clear</button>
        </div>
      )}

      {error && (
        <div className="bg-red-900/50 border border-red-700/50 text-red-300 px-3 py-2 rounded-lg text-sm flex items-center gap-2" role="alert">
          <strong className="font-bold">!</strong>
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-lg font-mono hover:text-white" aria-label="Dismiss error">×</button>
        </div>
      )}
      
      <div className="flex-grow"></div>

      {mode === 'environment' && editedImage && !isLoading && !maskImage && (
        <Section title="Refinement Controls" defaultOpen={false}>
          {/* Text Refinement */}
          <div className="flex gap-2">
            <input type="text" value={refinementPrompt} onChange={(e) => setRefinementPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !isLoading && handleRefineClick()} placeholder="e.g., 'make it nighttime'" className="flex-grow bg-zinc-800/50 border border-white/10 rounded-lg p-2 text-sm text-gray-100 placeholder-gray-400 focus:ring-2 focus:ring-lime-400" aria-label="Refinement prompt" />
            <button onClick={handleRefineClick} disabled={isLoading || !refinementPrompt.trim()} className="flex items-center justify-center gap-2 bg-zinc-700/60 hover:bg-zinc-700/90 disabled:bg-zinc-600 disabled:text-gray-400 text-white font-bold py-2 px-4 rounded-lg transition-all border border-white/10 text-sm">
              <SparklesIcon className="w-4 h-4" /> Refine
            </button>
          </div>

          <div>
            <label htmlFor="fidelity-slider" className="block text-xs font-medium text-gray-300 mb-1">Fidelity to Original: <span className="font-bold text-lime-400">{fidelityLabel}</span></label>
            <div className="flex items-center gap-2">
                <input id="fidelity-slider" type="range" min="0" max="100" value={fidelity} onChange={(e) => onFidelityChange(Number(e.target.value))} className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-lime-500" disabled={isLoading} aria-label="Fidelity to Original" />
                <button onClick={onApplyFidelity} disabled={isLoading} className="flex items-center justify-center gap-2 bg-zinc-700/60 hover:bg-zinc-700/90 disabled:bg-zinc-600 text-white font-bold py-2 px-4 rounded-lg transition-all border border-white/10 text-sm">
                    <AnchorIcon className="w-4 h-4" /> Apply
                </button>
            </div>
          </div>
        </Section>
      )}

      {/* Main Action Buttons */}
      <div className="flex flex-col gap-3 pt-2">
        {mode === 'generator' && has3DModel && onStartHandTracking && (
             <button onClick={onStartHandTracking} disabled={isLoading} className="w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-600 disabled:text-gray-400 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-black focus:ring-blue-500 text-lg shadow-lg">
                <LayersIcon className="w-6 h-6" /> AR Hand Tracking
             </button>
        )}
        {canPlaceObject && (
          <button onClick={onStartComposition} disabled={isLoading} className="w-full flex items-center justify-center gap-3 bg-fuchsia-600 hover:bg-fuchsia-700 disabled:bg-zinc-600 disabled:text-gray-400 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-black focus:ring-fuchsia-500 text-lg shadow-lg">
            <LayersIcon className="w-6 h-6" /> Place Object in Scene
          </button>
        )}
        <button onClick={handleGenerateClick} disabled={isButtonDisabled()} className="w-full flex items-center justify-center gap-3 bg-lime-500 hover:bg-lime-600 disabled:bg-zinc-600 disabled:text-gray-400 disabled:cursor-not-allowed text-black font-bold py-3 px-4 rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-black focus:ring-lime-500 text-lg shadow-[0_4px_20px_rgba(163,230,53,0.3)] hover:shadow-[0_6px_25px_rgba(163,230,53,0.4)] disabled:shadow-none">
          {isDownloadingModel ? 'Downloading...' : (isLoading ? getButtonText() : <><SparklesIcon className="w-6 h-6" /> {getButtonText()}</>)}
        </button>
      </div>
    </div>
  );
};
