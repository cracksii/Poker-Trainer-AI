import React, { useEffect, useRef, useState } from 'react';

interface GameLogProps {
  logs: string[];
}

export const GameLog: React.FC<GameLogProps> = ({ logs }) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const logEndRef = useRef<HTMLDivElement>(null);

  // Auto scroll to bottom when logs change
  useEffect(() => {
    if (isExpanded && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isExpanded]);

  return (
    <div className={`fixed left-0 top-1/2 transform -translate-y-1/2 z-20 transition-all duration-300 ${isExpanded ? 'w-64' : 'w-10'} h-96 flex bg-gray-900/80 backdrop-blur-md border border-gray-700/50 rounded-r-xl overflow-hidden shadow-2xl`}>
      
      {/* Toggle Button */}
      <button 
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-10 h-full flex flex-col items-center justify-center bg-gray-800 hover:bg-gray-700 transition-colors border-r border-gray-700/50 text-gray-400 hover:text-white"
      >
        <span className="transform -rotate-90 whitespace-nowrap font-bold tracking-widest text-xs uppercase mb-4">
          Game Log
        </span>
        <span>{isExpanded ? '◀' : '▶'}</span>
      </button>

      {/* Content */}
      <div className={`flex-1 flex flex-col h-full ${isExpanded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}>
        <div className="!p-5 bg-gray-900/90 border-b border-gray-800 shadow-sm z-10">
          <h3 className="text-gray-300 font-bold text-sm">Action History</h3>
        </div>
        
        <div className="flex-1 !p-5 overflow-y-auto space-y-3 text-xs scrollbar-thin">
          {logs.length === 0 ? (
            <p className="text-gray-600 italic text-center mt-4">Waiting for game to start...</p>
          ) : (
            logs.map((log, i) => {
              // Simple highlighting heuristic
              const isHighlight = log.includes('You ') || log.includes('Hero');
              const isWin = log.includes('wins');
              const isEliminated = log.includes('eliminated');
              
              let textColor = 'text-gray-400';
              if (isHighlight) textColor = 'text-blue-300 font-medium';
              if (isWin) textColor = 'text-green-400 font-bold';
              if (isEliminated) textColor = 'text-red-400 font-medium';

              return (
                <div key={i} className={`${textColor} pb-1 border-b border-gray-800/30 last:border-0`}>
                  {log}
                </div>
              );
            })
          )}
          <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
};
