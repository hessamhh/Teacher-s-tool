

import React, { useState, useEffect } from 'react';
import type { ObsSceneItem } from '../types';
import { ObsIcon, EyeIcon, EyeOffIcon, TrashIcon, ChevronDownIcon } from './icons';

interface ObsControlTrayProps {
  isExpanded: boolean;
  onToggle: () => void;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  sceneItems: ObsSceneItem[];
  onConnect: (address: string, password?: string) => void;
  onDisconnect: () => void;
  onToggleVisibility: (itemId: number, isVisible: boolean) => void;
  onRemoveItem: (itemId: number, sourceName: string) => void;
  objectScale: number;
  onObjectScaleChange: (scale: number) => void;
}

export const ObsControlTray: React.FC<ObsControlTrayProps> = ({
  isExpanded,
  onToggle,
  isConnected,
  isConnecting,
  error,
  sceneItems,
  onConnect,
  onDisconnect,
  onToggleVisibility,
  onRemoveItem,
  objectScale,
  onObjectScaleChange,
}) => {
  const [address, setAddress] = useState('ws://localhost:4455');
  const [password, setPassword] = useState('');
  
  useEffect(() => {
    const savedAddress = localStorage.getItem('obs-address');
    const savedPassword = localStorage.getItem('obs-password');
    if (savedAddress) setAddress(savedAddress);
    if (savedPassword) setPassword(savedPassword);
  }, []);

  const StatusIndicator = () => {
    if (isConnecting) return <div className="w-2.5 h-2.5 bg-yellow-400 rounded-full animate-pulse" title="Connecting..."></div>;
    if (isConnected) return <div className="w-2.5 h-2.5 bg-green-400 rounded-full" title="Connected"></div>;
    return <div className="w-2.5 h-2.5 bg-red-500 rounded-full" title="Disconnected"></div>;
  };

  return (
    <div className="bg-zinc-900/40 backdrop-blur-xl border border-white/10 rounded-2xl shadow-lg transition-all duration-300">
        <button 
            className="p-4 flex items-center gap-3 w-full text-left"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-controls="obs-tray-content"
        >
            <ObsIcon className="w-7 h-7 text-lime-400" />
            <h2 className="text-lg font-bold flex-grow">OBS Live Asset Tray</h2>
            <StatusIndicator />
            <ChevronDownIcon className={`w-6 h-6 text-gray-400 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
        
        <div 
            id="obs-tray-content"
            className={`transition-all duration-300 ease-in-out overflow-hidden ${isExpanded ? 'max-h-[500px] opacity-100' : 'max-h-0 opacity-0'}`}
        >
            <div className="px-4 pb-4 flex flex-col gap-4">
                <div className="border-t border-white/10 pt-4">
                    {!isConnected ? (
                        <div className="flex flex-col items-center gap-2">
                            <input
                                type="text"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder="ws://localhost:4455"
                                className="bg-zinc-800/50 border border-white/10 rounded-md px-2 py-1.5 text-sm w-full"
                                disabled={isConnecting}
                            />
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Password (optional)"
                                className="bg-zinc-800/50 border border-white/10 rounded-md px-2 py-1.5 text-sm w-full"
                                disabled={isConnecting}
                            />
                            <button
                                onClick={() => onConnect(address, password)}
                                disabled={isConnecting}
                                className="bg-lime-500 hover:bg-lime-600 text-black font-bold px-4 py-2 rounded-md text-sm transition-colors w-full"
                            >
                                {isConnecting ? 'Connecting...' : 'Connect'}
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center gap-2">
                                <label htmlFor="obs-scale" className="text-sm text-gray-300 whitespace-nowrap">Object Size:</label>
                                <input
                                    id="obs-scale"
                                    type="range"
                                    min="10"
                                    max="100"
                                    value={objectScale}
                                    onChange={(e) => onObjectScaleChange(Number(e.target.value))}
                                    className="w-full accent-lime-400"
                                    aria-label="Object size in OBS"
                                />
                                <span className="text-sm font-mono text-gray-200 w-12 text-right">{objectScale}%</span>
                            </div>
                            <button
                                onClick={onDisconnect}
                                className="bg-red-500/80 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-md text-sm transition-colors w-full"
                            >
                                Disconnect
                            </button>
                        </div>
                    )}
                </div>
                {error && <div className="text-center text-red-400 bg-red-900/30 p-2 text-sm rounded-md border border-red-800/50">{error}</div>}

                <div className="h-32 overflow-y-auto p-2 bg-black/20 rounded-lg">
                    {isConnected && sceneItems.length > 0 ? (
                        <ul className="space-y-2">
                            {sceneItems.map(item => (
                                <li key={item.itemId} className="flex items-center justify-between bg-zinc-800/40 p-2 rounded-md">
                                    <span className="text-sm truncate" title={item.sourceName}>{item.sourceName}</span>
                                    <div className="flex items-center gap-2">
                                        <button onClick={() => onToggleVisibility(item.itemId, item.isVisible)} title="Toggle Visibility">
                                            {item.isVisible ? <EyeIcon className="w-5 h-5 text-gray-300 hover:text-white" /> : <EyeOffIcon className="w-5 h-5 text-gray-500 hover:text-gray-300" />}
                                        </button>
                                        <button onClick={() => onRemoveItem(item.itemId, item.sourceName)} title="Remove from Scene">
                                            <TrashIcon className="w-5 h-5 text-gray-400 hover:text-red-500" />
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="flex items-center justify-center h-full text-gray-500">
                            <p className="text-sm">{isConnected ? "Add assets to see them here." : "Connect to OBS to manage assets."}</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    </div>
  );
};