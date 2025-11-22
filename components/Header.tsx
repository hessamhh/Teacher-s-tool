import React from 'react';
import { AppLogoIcon } from './icons';

interface HeaderProps {
  mode: 'environment' | 'object' | 'generator';
  onModeChange: (mode: 'environment' | 'object' | 'generator') => void;
}

export const Header: React.FC<HeaderProps> = ({ mode, onModeChange }) => {
  const buttonBaseClasses = "px-4 py-2 text-sm font-semibold transition-all duration-200 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-lime-400 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950";
  const activeClasses = "bg-lime-500 text-gray-900 shadow-lg";
  const inactiveClasses = "text-gray-400 hover:bg-zinc-800/50 hover:text-gray-200";

  return (
    <header className="mb-4">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="bg-zinc-800/50 backdrop-blur-lg p-3 rounded-2xl border border-white/10 shadow-md">
            <AppLogoIcon className="w-8 h-8 text-lime-400"/>
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-gray-100">
              Creative Image Studio
            </h1>
            <p className="text-sm text-gray-400">
              Transform environments, extract objects, or generate them from scratch.
            </p>
          </div>
        </div>
        
        <div className="mt-4 sm:mt-0 bg-zinc-900/60 p-1.5 rounded-lg border border-white/10 backdrop-blur-xl">
          <nav className="flex space-x-1" aria-label="Tabs">
            <button 
              onClick={() => onModeChange('environment')} 
              className={`${buttonBaseClasses} ${mode === 'environment' ? activeClasses : inactiveClasses}`}
              aria-current={mode === 'environment' ? 'page' : undefined}
            >
              Environment
            </button>
            <button 
              onClick={() => onModeChange('object')} 
              className={`${buttonBaseClasses} ${mode === 'object' ? activeClasses : inactiveClasses}`}
              aria-current={mode === 'object' ? 'page' : undefined}
            >
              Object
            </button>
            <button 
              onClick={() => onModeChange('generator')} 
              className={`${buttonBaseClasses} ${mode === 'generator' ? activeClasses : inactiveClasses}`}
              aria-current={mode === 'generator' ? 'page' : undefined}
            >
              Generator
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
};
