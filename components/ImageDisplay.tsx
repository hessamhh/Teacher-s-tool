
import React, { useState } from 'react';
import type { ImageFile } from '../types';
import { Spinner } from './Spinner';
import { DownloadIcon, CropIcon, BrushIcon, UndoIcon, RedoIcon, BackgroundRemovalIcon, RefreshIcon, RemovePersonIcon, SendToIcon, PlusIcon, CopyIcon, CheckIcon } from './icons';

interface ImageDisplayProps {
  label: string;
  image: ImageFile | null;
  loadingMessage?: string;
  placeholder?: React.ReactNode;
  onDownload?: () => void;
  onAddToObs?: () => void;
  onAdjustCrop?: () => void;
  onEditSelection?: () => void;
  onRemoveBackground?: () => void;
  onRegenerate?: () => void;
  onRemovePerson?: () => void;
  onRevert?: () => void;
  aspectRatio?: number;
  maskImage?: ImageFile | null;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onNewObject?: () => void;
  suggestions?: string[];
  isGeneratingSuggestions?: boolean;
  onSuggestionSelect?: (suggestion: string) => void;
}

const ActionButton: React.FC<{
  onClick: () => void;
  'aria-label': string;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ children, ...props }) => (
  <button
    {...props}
    className="p-3 bg-black/30 hover:bg-black/50 backdrop-blur-md border border-white/10 rounded-full text-gray-200 hover:text-white transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-900 focus:ring-lime-500 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-black/30"
  >
    {children}
  </button>
);

export const ImageDisplay: React.FC<ImageDisplayProps> = ({ 
  label, 
  image, 
  loadingMessage, 
  placeholder, 
  onDownload, 
  onAddToObs,
  onAdjustCrop, 
  onEditSelection, 
  onRemoveBackground,
  onRegenerate,
  onRemovePerson,
  onRevert,
  aspectRatio, 
  maskImage,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onNewObject,
  suggestions,
  isGeneratingSuggestions,
  onSuggestionSelect,
}) => {
  const [isCopied, setIsCopied] = useState(false);

  const handleCopyToClipboard = async () => {
    if (!image) return;
    try {
      const response = await fetch(image.base64);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob,
        }),
      ]);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy image: ", err);
    }
  };

  const hasHistoryControls = onUndo || onRedo;
  const hasMainActions = onNewObject || onRegenerate || onEditSelection || onRemovePerson || onRemoveBackground || onAdjustCrop || onRevert;
  const hasExportActions = onAddToObs || onDownload;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-center h-14 px-1">
        <h2 className="text-lg font-bold text-gray-300">{label}</h2>
        <div className="flex items-center gap-2">
          {/* --- History Group --- */}
          {hasHistoryControls && (
            <>
              {onUndo && (
                  <ActionButton onClick={onUndo} disabled={!canUndo} aria-label="Undo change" title="Undo">
                    <UndoIcon className="w-6 h-6" />
                  </ActionButton>
              )}
              {onRedo && (
                  <ActionButton onClick={onRedo} disabled={!canRedo} aria-label="Redo change" title="Redo">
                    <RedoIcon className="w-6 h-6" />
                  </ActionButton>
              )}
            </>
          )}

          {hasHistoryControls && hasMainActions && <div className="w-px h-6 bg-white/10 mx-1"></div>}

          {/* --- Main Actions Group --- */}
          {hasMainActions && (
             <>
                {onNewObject && (
                  <ActionButton onClick={onNewObject} aria-label="Start new object" title="New Object">
                    <PlusIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                {onRegenerate && (
                  <ActionButton onClick={onRegenerate} aria-label="Regenerate image" title="Regenerate">
                    <RefreshIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                {onEditSelection && (
                  <ActionButton onClick={onEditSelection} aria-label="Edit a selection" title="Edit Selection">
                    <BrushIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                {onRemovePerson && (
                  <ActionButton onClick={onRemovePerson} aria-label="Remove person from scene" title="Remove Person">
                    <RemovePersonIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                {onRemoveBackground && (
                  <ActionButton onClick={onRemoveBackground} aria-label="Remove background" title="Remove Background">
                    <BackgroundRemovalIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                {onAdjustCrop && (
                  <ActionButton onClick={onAdjustCrop} aria-label="Adjust crop" title="Adjust Crop">
                    <CropIcon className="w-6 h-6" />
                  </ActionButton>
                )}
                 {onRevert && (
                  <ActionButton onClick={onRevert} aria-label="Revert to original image" title="Revert to Original">
                    <UndoIcon className="w-6 h-6" />
                  </ActionButton>
                )}
             </>
          )}

          {hasMainActions && hasExportActions && <div className="w-px h-6 bg-white/10 mx-1"></div>}

          {/* --- Export Group --- */}
          {hasExportActions && (
            <>
              {onAddToObs && (
                <ActionButton onClick={onAddToObs} aria-label="Add to OBS" title="Add to OBS">
                  <SendToIcon className="w-6 h-6" />
                </ActionButton>
              )}
              {onDownload && (
                  <>
                    <ActionButton onClick={handleCopyToClipboard} aria-label="Copy to clipboard" title="Copy to Clipboard">
                        {isCopied ? <CheckIcon className="w-6 h-6 text-lime-400" /> : <CopyIcon className="w-6 h-6" />}
                    </ActionButton>
                    <ActionButton onClick={onDownload} aria-label="Download image" title="Download">
                        <DownloadIcon className="w-6 h-6" />
                    </ActionButton>
                  </>
              )}
            </>
          )}
        </div>
      </div>
      <div 
        className="relative w-full bg-zinc-900/30 backdrop-blur-xl rounded-2xl overflow-hidden shadow-lg border border-white/10"
        style={{ aspectRatio: aspectRatio ? `${aspectRatio}` : '16 / 9' }}
      >
        {loadingMessage ? (
          <div 
            className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-md z-10 p-4"
            aria-live="assertive"
            role="status"
          >
            <Spinner />
            <p className="mt-4 text-center text-gray-300 font-medium">{loadingMessage}</p>
          </div>
        ) : image ? (
          <>
            <img
              src={image.base64}
              alt={label}
              className="w-full h-full object-cover"
            />
            {maskImage && (
              <div
                className="absolute inset-0 w-full h-full pointer-events-none"
                style={{
                  backgroundColor: 'rgba(239, 68, 68, 0.5)', // red-500 with 50% opacity
                  maskImage: `url(${maskImage.base64})`,
                  maskSize: '100% 100%',
                  WebkitMaskImage: `url(${maskImage.base64})`,
                  WebkitMaskSize: '100% 100%',
                }}
              />
            )}
          </>
        ) : (
          placeholder
        )}
      </div>
      {onSuggestionSelect && (
        <div className="flex flex-wrap items-center gap-2 min-h-[2.25rem] px-1 mt-1">
          {isGeneratingSuggestions ? (
              <span className="text-sm text-gray-400 italic">Generating ideas...</span>
          ) : suggestions && suggestions.length > 0 ? (
              suggestions.map(suggestion => (
                  <button
                      key={suggestion}
                      onClick={() => onSuggestionSelect(suggestion)}
                      className="px-3 py-1 bg-zinc-700/50 hover:bg-zinc-700/80 text-gray-200 text-sm rounded-full transition-colors border border-white/10"
                  >
                      {suggestion}
                  </button>
              ))
          ) : (
            image && <span className="text-sm text-gray-500">Suggestions will appear here.</span>
          )}
        </div>
      )}
    </div>
  );
};