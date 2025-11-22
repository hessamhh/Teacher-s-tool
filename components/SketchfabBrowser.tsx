
import React, { useState, useEffect } from 'react';
import { searchSketchfabModels, downloadSketchfabModel, type SketchfabModel } from '../services/sketchfabService';
import { saveAssetToLibrary } from '../services/libraryService';
import { SketchfabIcon, PlusIcon, PhotoIcon } from './icons';
import { Spinner } from './Spinner';

interface SketchfabBrowserProps {
    onModelSelect: (file: File) => void;
    onLoadingChange: (isLoading: boolean) => void;
    onError: (error: string | null) => void;
}

const getBestThumbnail = (model: SketchfabModel) => {
    if (!model.thumbnails || !model.thumbnails.images) return null;
    const images = model.thumbnails.images;
    if (images.length === 0) return null;
    
    // Sort by width descending to find best quality
    const sorted = [...images].sort((a, b) => b.width - a.width);
    
    // Prefer something around 600px for the larger view
    return sorted.find(img => img.width >= 600)?.url || sorted[0]?.url;
};

// Helper to fetch thumbnail as blob for offline storage
const fetchThumbnailAsBlob = async (url: string): Promise<Blob | null> => {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        return await response.blob();
    } catch (e) {
        // CORS is common here, just ignore if it fails
        return null;
    }
};

export const SketchfabBrowser: React.FC<SketchfabBrowserProps> = ({ onModelSelect, onLoadingChange, onError }) => {
    const [query, setQuery] = useState('');
    const [token, setToken] = useState('66c201fc930d41d8a424b658b0736e7d'); // Default token
    const [results, setResults] = useState<SketchfabModel[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
    const [showTokenInput, setShowTokenInput] = useState(false);
    const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

    useEffect(() => {
        const savedToken = localStorage.getItem('sketchfab-token');
        if (savedToken) setToken(savedToken);
    }, []);

    const handleTokenChange = (newToken: string) => {
        setToken(newToken);
        localStorage.setItem('sketchfab-token', newToken);
    };

    const handleSearch = async (isLoadMore = false) => {
        if (!query.trim()) return;
        if (!token.trim()) {
            onError("Please enter a Sketchfab API Token.");
            setShowTokenInput(true);
            return;
        }

        setIsSearching(true);
        onError(null);

        try {
            const cursor = isLoadMore ? nextCursor : undefined;
            const result = await searchSketchfabModels(query, token, cursor);

            if (result.error) {
                onError(result.error);
            } else if (result.data) {
                if (isLoadMore) {
                    setResults(prev => [...prev, ...result.data!.results]);
                } else {
                    setResults(result.data.results);
                    setFailedImages(new Set()); // Reset failed images on new search
                }
                
                const nextUrl = result.data.next;
                if (nextUrl) {
                    const url = new URL(nextUrl);
                    setNextCursor(url.searchParams.get('cursor') || undefined);
                } else {
                    setNextCursor(undefined);
                }
            }
        } catch (e) {
            onError(e instanceof Error ? e.message : "Failed to search Sketchfab");
        } finally {
            setIsSearching(false);
        }
    };

    const handleDownload = async (model: SketchfabModel) => {
        onLoadingChange(true);
        onError(null);
        
        try {
            const result = await downloadSketchfabModel(model.uid, token);
            
            if (result.error) {
                onError(result.error);
            } else if (result.data) {
                onModelSelect(result.data);

                // Auto-save to Library
                const thumbnailUrl = getBestThumbnail(model);
                let thumbnailBlob: Blob | null = null;
                
                if (thumbnailUrl) {
                     thumbnailBlob = await fetchThumbnailAsBlob(thumbnailUrl);
                }
                
                const fileToSave = new File([result.data], model.name, { type: result.data.type });
                await saveAssetToLibrary(fileToSave, thumbnailBlob, 'model', thumbnailUrl || undefined);
            }
        } catch (e) {
             onError(e instanceof Error ? e.message : "Failed to download model");
        } finally {
            onLoadingChange(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleSearch();
        }
    };

    const handleImageError = (uid: string) => {
        setFailedImages(prev => {
            const newSet = new Set(prev);
            newSet.add(uid);
            return newSet;
        });
    };

    return (
        <div className="flex flex-col gap-4 w-full">
            <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                    <input 
                        type="text" 
                        value={query} 
                        onChange={(e) => setQuery(e.target.value)} 
                        onKeyDown={handleKeyDown}
                        placeholder="Search 3D models..." 
                        className="flex-grow bg-zinc-800/50 border border-white/10 rounded-lg p-2 text-sm text-gray-100 focus:ring-2 focus:ring-lime-400 placeholder-gray-500"
                    />
                    <button 
                        onClick={() => handleSearch(false)} 
                        disabled={isSearching}
                        className="bg-lime-600 hover:bg-lime-700 text-white px-3 py-2 rounded-lg text-sm font-bold flex items-center gap-2 min-w-[90px] justify-center shadow-sm"
                    >
                        {isSearching ? <Spinner /> : <SketchfabIcon className="w-4 h-4" />}
                        Search
                    </button>
                </div>
                <button 
                    onClick={() => setShowTokenInput(!showTokenInput)} 
                    className="text-xs text-gray-500 hover:text-gray-300 text-left w-fit underline decoration-gray-600"
                >
                    {showTokenInput ? "Hide API Token" : "Configure API Token"}
                </button>
                {showTokenInput && (
                    <input 
                        type="password" 
                        value={token} 
                        onChange={(e) => handleTokenChange(e.target.value)} 
                        placeholder="Paste Sketchfab API Token" 
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-2 text-xs text-gray-300 focus:ring-1 focus:ring-lime-500"
                    />
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 w-full max-h-[400px] overflow-y-auto pr-2 content-start">
                {results.map(model => {
                    const thumbUrl = getBestThumbnail(model);
                    const hasThumb = thumbUrl && !failedImages.has(model.uid);
                    
                    return (
                        <div 
                            key={model.uid} 
                            onClick={() => handleDownload(model)}
                            className="group relative block bg-zinc-900 rounded-lg overflow-hidden border border-white/10 hover:border-lime-500/50 transition-colors duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-lime-500 text-left shadow-sm hover:shadow-md w-full shrink-0 min-h-[220px]"
                            aria-label={`Download ${model.name}`}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleDownload(model); } }}
                        >
                            <div className="relative w-full h-40 min-h-[10rem] bg-zinc-800 overflow-hidden">
                                 {hasThumb ? (
                                    <img 
                                        src={thumbUrl} 
                                        alt={model.name} 
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 transform-gpu"
                                        onError={() => handleImageError(model.uid)}
                                    />
                                 ) : (
                                    <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 gap-2">
                                        <PhotoIcon className="w-12 h-12 opacity-50" />
                                    </div>
                                 )}
                                
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent opacity-60 group-hover:opacity-90 transition-opacity duration-200" />
                                
                                <div className="absolute bottom-0 left-0 right-0 p-3">
                                     <div className="flex items-end justify-between">
                                        <span className="text-xs font-mono text-lime-400 bg-black/60 px-2 py-1 rounded backdrop-blur-sm border border-white/5">FREE</span>
                                        <div className="bg-lime-500 text-black rounded-full p-2 shadow-lg transform translate-y-10 group-hover:translate-y-0 transition-transform duration-200">
                                            <PlusIcon className="w-4 h-4" />
                                        </div>
                                     </div>
                                </div>
                            </div>
                            <div className="p-3 w-full bg-zinc-900">
                                <div>
                                    <h4 className="text-sm font-bold text-gray-200 truncate block w-full mb-1" title={model.name}>{model.name}</h4>
                                    <p className="text-xs text-gray-500 truncate block w-full">by {model.user.displayName}</p>
                                </div>
                            </div>
                        </div>
                    );
                })}
                
                {results.length === 0 && !isSearching && (
                    <div className="flex flex-col items-center justify-center py-10 text-gray-500 gap-2 border-2 border-dashed border-zinc-800 rounded-xl bg-zinc-900/30">
                        <SketchfabIcon className="w-8 h-8 opacity-20" />
                        <p className="text-sm">{query ? "No downloadable results." : "Search for 3D models."}</p>
                    </div>
                )}
                
                {isSearching && (
                     <div className="flex justify-center py-8">
                        <Spinner />
                     </div>
                )}
            </div>
             
            {results.length > 0 && nextCursor && !isSearching && (
                <button 
                    onClick={() => handleSearch(true)} 
                    className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-gray-300 text-sm font-medium rounded-lg border border-white/5 transition-colors"
                >
                    Load More Results
                </button>
            )}
        </div>
    );
};
