
import type { LibraryAsset, ServiceResponse } from '../types';

// Use simple in-memory storage to avoid IndexedDB issues causing app crash on load
// This means data will be lost on reload, but ensures the app works reliably in all environments.
const memoryStorage: LibraryAsset[] = [];

const generateId = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        try {
            return crypto.randomUUID();
        } catch (e) {
            console.warn('crypto.randomUUID failed, falling back to polyfill', e);
        }
    }
    
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
};

export const saveAssetToLibrary = async (
  file: File, 
  thumbnail: Blob | null, 
  type: 'model' | 'image' = 'model',
  thumbnailUrl?: string
): Promise<ServiceResponse<LibraryAsset>> => {
  try {
    const asset: LibraryAsset = {
      id: generateId(),
      name: file.name,
      file: file,
      mimeType: file.type,
      thumbnail,
      thumbnailUrl,
      createdAt: Date.now(),
      type
    };
    
    memoryStorage.push(asset);
    return { data: asset, error: null };
  } catch (error) {
    console.error("Failed to save asset:", error);
    return { data: null, error: "Failed to save to library." };
  }
};

export const getLibraryAssets = async (): Promise<ServiceResponse<LibraryAsset[]>> => {
  try {
    // Sort by newest first
    const assets = [...memoryStorage].sort((a, b) => b.createdAt - a.createdAt);
    return { data: assets, error: null };
  } catch (error) {
    console.error("Failed to fetch assets:", error);
    return { data: null, error: "Failed to load library." };
  }
};

export const deleteLibraryAsset = async (id: string): Promise<ServiceResponse<boolean>> => {
  try {
    const index = memoryStorage.findIndex(a => a.id === id);
    if (index !== -1) {
        memoryStorage.splice(index, 1);
        return { data: true, error: null };
    }
    return { data: false, error: "Asset not found." };
  } catch (error) {
    console.error("Failed to delete asset:", error);
    return { data: null, error: "Failed to delete asset." };
  }
};
