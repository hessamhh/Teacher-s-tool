

import JSZip from 'jszip';
import type { ServiceResponse } from '../types';

const BASE_URL = 'https://api.sketchfab.com/v3';

export interface SketchfabModel {
    uid: string;
    name: string;
    description: string;
    thumbnails: {
        images: { url: string; width: number; height: number }[];
    };
    user: {
        displayName: string;
        profileUrl: string;
    };
    license: {
        label: string;
    };
    uri: string;
}

interface SketchfabSearchResponse {
    results: SketchfabModel[];
    next?: string;
    previous?: string;
}

interface DownloadInfo {
    gltf?: { url: string; size: number };
    glb?: { url: string; size: number };
    usdz?: { url: string; size: number };
    source?: { url: string; size: number };
}

const formatError = (error: unknown, context: string): string => {
    console.error(`Error during ${context}:`, error);
    if (error instanceof Error) {
        return `Failed during ${context}: ${error.message}`;
    }
    return `An unknown error occurred during ${context}.`;
};

export const searchSketchfabModels = async (query: string, token: string, cursor?: string): Promise<ServiceResponse<SketchfabSearchResponse>> => {
    try {
        const url = new URL(`${BASE_URL}/search`);
        url.searchParams.append('type', 'models');
        url.searchParams.append('q', query);
        url.searchParams.append('downloadable', 'true');
        url.searchParams.append('sort_by', '-likeCount'); // Sort by popularity
        
        if (cursor) {
            url.searchParams.append('cursor', cursor);
        }

        const response = await fetch(url.toString(), {
            headers: {
                'Authorization': `Token ${token}`
            }
        });

        if (!response.ok) {
            if (response.status === 401) {
                throw new Error('Invalid Sketchfab API Token.');
            }
            throw new Error(`Search failed: ${response.statusText}`);
        }

        const data = await response.json();
        return { data, error: null };

    } catch (error) {
        return { data: null, error: formatError(error, 'Sketchfab search') };
    }
};

export const downloadSketchfabModel = async (uid: string, token: string): Promise<ServiceResponse<File>> => {
    try {
        // 1. Fetch download URL info
        const downloadInfoUrl = `${BASE_URL}/models/${uid}/download`;
        const infoResponse = await fetch(downloadInfoUrl, {
            headers: {
                'Authorization': `Token ${token}`
            }
        });

        if (!infoResponse.ok) {
             if (infoResponse.status === 401) {
                throw new Error('Unauthorized. Check your API Token.');
            }
            throw new Error(`Failed to get download URL: ${infoResponse.statusText}`);
        }

        const downloadInfo: DownloadInfo = await infoResponse.json();
        
        // Prioritize GLB, then GLTF. 
        const targetFormat = downloadInfo.glb || downloadInfo.gltf;
        
        if (!targetFormat) {
            throw new Error('No compatible GLB or GLTF format found for this model.');
        }

        // 2. Download the file
        const fileResponse = await fetch(targetFormat.url);
        if (!fileResponse.ok) {
            throw new Error(`Failed to download model file: ${fileResponse.statusText}`);
        }

        const blob = await fileResponse.blob();
        
        // 3. Process the downloaded blob
        
        // CHECK IF RAW GLB by checking Magic Bytes (glTF in ASCII)
        // Header: 0x46546C67
        const buffer = await blob.slice(0, 4).arrayBuffer();
        const header = new DataView(buffer);
        
        let isGlb = false;
        if (buffer.byteLength >= 4) {
             isGlb = 
                header.getUint8(0) === 0x67 && // g
                header.getUint8(1) === 0x6C && // l
                header.getUint8(2) === 0x54 && // T
                header.getUint8(3) === 0x46;   // F
        }
        
        if (isGlb) {
             // It's a raw GLB file, return it directly
             const file = new File([blob], 'model.glb', { type: 'model/gltf-binary' });
             return { data: file, error: null };
        }

        // IF NOT GLB, TRY UNZIP
        try {
            const zip = await JSZip.loadAsync(blob);
            
            let glbFile: JSZip.JSZipObject | null = null;
            
            // Look for a .glb file in the zip root or nested
            zip.forEach((relativePath, zipEntry) => {
                if (relativePath.toLowerCase().endsWith('.glb') && !zipEntry.dir) {
                    glbFile = zipEntry;
                }
            });

            if (glbFile) {
                 // @ts-ignore - async is valid in jszip v3
                 const glbBlob = await (glbFile as JSZip.JSZipObject).async('blob');
                 const file = new File([glbBlob], 'model.glb', { type: 'model/gltf-binary' });
                 return { data: file, error: null };
            }
            
            throw new Error('The downloaded archive did not contain a single .glb file.');

        } catch (zipError) {
             console.error("Zip extraction failed:", zipError);
             // Improve error message if it's the specific "end of central directory" error which means it's not a zip
             if (zipError instanceof Error && zipError.message.includes("end of central directory")) {
                 throw new Error("Downloaded file is not a valid GLB or ZIP archive.");
             }
             throw new Error(`Failed to process model file. It does not appear to be a valid ZIP or a raw GLB file.`);
        }

    } catch (error) {
        return { data: null, error: formatError(error, 'downloading model') };
    }
};
