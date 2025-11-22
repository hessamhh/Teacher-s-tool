
import React, { useState, useEffect } from 'react';
import { getLibraryAssets, deleteLibraryAsset } from '../services/libraryService';
import type { LibraryAsset } from '../types';
import { TrashIcon, DiceIcon, PhotoIcon, LibraryIcon } from './icons';
import { Spinner } from './Spinner';

interface LibraryBrowserProps {
    onAssetSelect: (file: File) => void;
    onError: (error: string | null) => void;
}

export const LibraryBrowser: React.FC<LibraryBrowserProps> = ({ onAssetSelect, onError }) => {
    const [assets, setAssets] = useState<LibraryAsset[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({});
    const [failedThumbnails, setFailedThumbnails] = useState<Set<string>>(new Set());

    const loadAssets = async () => {
        setIsLoading(true);
        const result = await getLibraryAssets();
        if (result.error) {
            onError(result.error);
        } else if (result.data) {
            setAssets(result.data);
        }
        setIsLoading(false);
    };
    
    useEffect(() => {
        loadAssets();
    }, []);

    useEffect(() => {
        const newUrls: Record<string, string> = {};
        assets.forEach(asset => {
            // Priority 1: Stored Blob
            if (asset.thumbnail instanceof Blob) {
                newUrls[asset.id] = URL.createObjectURL(asset.thumbnail);
            } 
            // Priority 2: Stored URL (fallback)
            else if (asset.thumbnailUrl) {
                 newUrls[asset.id] = asset.thumbnailUrl;
            }
            // Priority 3: The file itself if it is an image
            else if (asset.type === 'image' && asset.file instanceof Blob) {
                 newUrls[asset.id] = URL.createObjectURL(asset.file);
            }
        });
        setThumbnailUrls(newUrls);

        return () => {
            // Cleanup object URLs that are blobs
            Object.entries(newUrls).forEach(([id, url]) => {
                if (url.startsWith('blob:')) {
                    URL.revokeObjectURL(url);
                }
            });
        };
    }, [assets]);

    const handleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        if (window.confirm("Are you sure you want to delete this asset?")) {
            const result = await deleteLibraryAsset(id);
            if (result.data) {
                setAssets(prev => prev.filter(a => a.id !== id));
            } else {
                onError("Failed to delete asset.");
            }
        }
    };

    const handleSelect = (asset: LibraryAsset) => {
        const file = new File([asset.file], asset.name, { type: asset.mimeType });
        onAssetSelect(file);
    };

    const handleImageError = (id: string) => {
        setFailedThumbnails(prev => {
            const newSet = new Set(prev);
            newSet.add(id);
            return newSet;
        });
    };

    if (isLoading) {
        return <div className="flex justify-center p-8"><Spinner /></div>;
    }

    if (assets.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center p-10 text-gray-500 bg-zinc-900/30 rounded-xl border-2 border-dashed border-zinc-800">
                <LibraryIcon className="w-8 h-8 opacity-30 mb-2" />
                <p className="text-sm font-medium">Library is empty</p>
                <p className="text-xs text-gray-600 mt-1 text-center max-w-[200px]">Assets you upload or download will appear here automatically.</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 gap-4 w-full max-h-[400px] overflow-y-auto pr-2 content-start">
            {assets.map(asset => {
                const thumbUrl = thumbnailUrls[asset.id];
                const hasThumb = thumbUrl && !failedThumbnails.has(asset.id);

                return (
                    <div 
                        key={asset.id} 
                        className="group relative block bg-zinc-900 rounded-lg overflow-hidden border border-white/10 hover:border-lime-500/50 transition-colors duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-lime-500 shadow-sm hover:shadow-md w-full shrink-0 min-h-[220px]"
                        onClick={() => handleSelect(asset)}
                    >
                        <div className="relative w-full h-40 min-h-[10rem] bg-zinc-800 overflow-hidden">
                            {hasThumb ? (
                                 <img 
                                    src={thumbUrl} 
                                    alt={asset.name} 
                                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 transform-gpu opacity-90 group-hover:opacity-100"
                                    onError={() => handleImageError(asset.id)}
                                />
                            ) : (
                                 <div className="w-full h-full flex items-center justify-center text-zinc-700 bg-zinc-800">
                                     <PhotoIcon className="w-12 h-12 opacity-30" />
                                </div>
                            )}
                            
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />

                            <button 
                                onClick={(e) => handleDelete(e, asset.id)}
                                className="absolute top-2 right-2 p-2 bg-red-500/90 hover:bg-red-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity transform scale-90 group-hover:scale-100 border border-white/10 shadow-sm"
                                title="Delete Asset"
                            >
                                <TrashIcon className="w-4 h-4" />
                            </button>
                            
                            <div className="absolute bottom-3 left-3">
                                <span className="text-xs font-bold text-zinc-300 bg-black/60 backdrop-blur-sm px-2 py-1 rounded uppercase tracking-wider border border-white/10">
                                    {asset.type === 'model' ? '3D' : 'IMG'}
                                </span>
                            </div>
                        </div>
                        <div className="p-3 w-full bg-zinc-900">
                            <div>
                                <h4 className="text-sm font-medium text-gray-200 truncate block w-full mb-1" title={asset.name}>{asset.name}</h4>
                                <p className="text-xs text-gray-500 truncate block w-full">
                                    {new Date(asset.createdAt).toLocaleDateString()}
                                </p>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
