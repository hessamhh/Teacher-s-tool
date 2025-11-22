
import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Spinner } from './Spinner';
import { CopyIcon, CheckIcon, TrashIcon } from './icons';
import type { ImageFile } from '../types';

interface ThreeDViewerProps {
  modelUrl: string;
  onClose: () => void;
  onCapture?: (image: ImageFile) => void;
}

export const ThreeDViewer: React.FC<ThreeDViewerProps> = ({ modelUrl, onClose, onCapture }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCopied, setIsCopied] = useState(false);
  
  // Refs for Three.js objects
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  
  const captureView = useCallback(() => {
     if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return null;
     
     // Temporarily upscale for high-quality capture
     const originalSize = new THREE.Vector2();
     rendererRef.current.getSize(originalSize);
     
     // Increase resolution by 2x for the snapshot
     const highResMult = 2;
     rendererRef.current.setSize(originalSize.width * highResMult, originalSize.height * highResMult);
     
     // Ensure aspect ratio remains correct
     cameraRef.current.aspect = (originalSize.width) / (originalSize.height); 
     cameraRef.current.updateProjectionMatrix();
     
     // Render high-res frame
     rendererRef.current.render(sceneRef.current, cameraRef.current);
     
     const dataUrl = rendererRef.current.domElement.toDataURL('image/png');
     
     // Restore original size
     rendererRef.current.setSize(originalSize.width, originalSize.height);
     rendererRef.current.render(sceneRef.current, cameraRef.current);
     
     return dataUrl;
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;

    const width = mountRef.current.clientWidth;
    const height = mountRef.current.clientHeight;

    // Scene setup
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Camera setup 
    // Near plane at 0.01 to prevent clipping on close zoom
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 1000);
    camera.position.set(0, 0.5, 4); // Positioned for a good view of a size ~4 object
    cameraRef.current = camera;

    // Renderer setup
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0x000000, 0); // Transparent background
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting - Enhanced for better visibility
    const ambientLight = new THREE.AmbientLight(0xffffff, 2.0);
    scene.add(ambientLight);

    const frontLight = new THREE.DirectionalLight(0xffffff, 2.5);
    frontLight.position.set(5, 10, 7);
    scene.add(frontLight);
    
    const backLight = new THREE.DirectionalLight(0xffffff, 1.5);
    backLight.position.set(-5, 5, -5);
    scene.add(backLight);
    
    const fillLight = new THREE.DirectionalLight(0xffffff, 1.0);
    fillLight.position.set(0, -5, 5);
    scene.add(fillLight);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enablePan = true;
    controlsRef.current = controls;
    
    // Loader
    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        const model = gltf.scene;
        
        // 1. Update matrix world to ensure bounding box calculations are correct
        model.updateMatrixWorld(true);

        // 2. Calculate bounding box including all children
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        
        // 3. Create a wrapper group to center and scale the model
        // This technique avoids issues with object pivots being far from geometry
        const wrapper = new THREE.Group();
        scene.add(wrapper);
        wrapper.add(model);
        
        // 4. Center the model's geometry at the wrapper's origin (0,0,0)
        // We subtract the bounding box center from the model's position
        model.position.sub(center);
        
        // 5. Scale the wrapper to a normalized size
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetSize = 4.0; // Make it nice and big in the view
        
        if (maxDim > 0) {
            const scale = targetSize / maxDim;
            wrapper.scale.setScalar(scale);
        } else {
            // Fallback for empty or point objects
            wrapper.scale.setScalar(1);
        }
        
        setIsLoading(false);
      },
      undefined,
      (error) => {
        console.error('An error happened loading the 3D model:', error);
        setIsLoading(false);
      }
    );

    // Animation Loop
    let animationId: number;
    const animate = () => {
      animationId = requestAnimationFrame(animate);
      
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current || !controlsRef.current) return;

      controlsRef.current.update();
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    };
    animate();

    // Handle Resize
    const handleResize = () => {
      if (!mountRef.current || !cameraRef.current || !rendererRef.current) return;
      const newWidth = mountRef.current.clientWidth;
      const newHeight = mountRef.current.clientHeight;
      cameraRef.current.aspect = newWidth / newHeight;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(newWidth, newHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationId);
      if (controlsRef.current) {
          controlsRef.current.dispose();
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
      }
      if (mountRef.current && rendererRef.current) {
        mountRef.current.removeChild(rendererRef.current.domElement);
      }
      // Dispose scene contents
      scene.traverse((object) => {
          if ((object as THREE.Mesh).isMesh) {
              (object as THREE.Mesh).geometry.dispose();
              const material = (object as THREE.Mesh).material;
              if (Array.isArray(material)) {
                  material.forEach(m => m.dispose());
              } else {
                  material.dispose();
              }
          }
      });
    };
  }, [modelUrl]);

  const handleSnapshot = async (toClipboard: boolean) => {
    const dataUrl = captureView();
    if (!dataUrl) return;

    if (toClipboard) {
        try {
            const response = await fetch(dataUrl);
            const blob = await response.blob();
            await navigator.clipboard.write([
                new ClipboardItem({ [blob.type]: blob }),
            ]);
            setIsCopied(true);
            
            // Automatically close after a short delay to show the checkmark
            setTimeout(() => {
                setIsCopied(false);
                onClose();
            }, 600);
        } catch (err) {
            console.error("Failed to copy 3D snapshot", err);
        }
    }
    
    if (onCapture) {
        onCapture({
            base64: dataUrl,
            mimeType: 'image/png',
            name: '3d_snapshot.png'
        });
    }
  };

  return (
    <div className="relative w-full h-full bg-zinc-900/30 backdrop-blur-xl rounded-2xl overflow-hidden shadow-lg border border-lime-500/30">
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <Spinner />
        </div>
      )}
      
      <div ref={mountRef} className="w-full h-full cursor-move" />
      
      <div className="absolute top-2 right-2 flex gap-2 z-20">
        <button 
            onClick={() => handleSnapshot(true)} 
            className="p-2 bg-black/50 hover:bg-black/70 text-white rounded-full backdrop-blur-md transition-colors border border-white/10"
            title="Copy Snapshot to Clipboard & Close"
        >
            {isCopied ? <CheckIcon className="w-5 h-5 text-lime-400" /> : <CopyIcon className="w-5 h-5" />}
        </button>
        <button 
            onClick={onClose} 
            className="p-2 bg-red-500/80 hover:bg-red-600 text-white rounded-full backdrop-blur-md transition-colors"
            title="Close 3D Viewer"
        >
            <TrashIcon className="w-5 h-5" />
        </button>
      </div>
      
      <div className="absolute bottom-2 left-2 pointer-events-none z-20">
        <div className="bg-black/50 backdrop-blur-md px-3 py-1 rounded-full border border-white/10 flex items-center gap-2">
            <p className="text-xs text-lime-400 font-bold">3D Interactive Mode</p>
        </div>
      </div>
    </div>
  );
};
