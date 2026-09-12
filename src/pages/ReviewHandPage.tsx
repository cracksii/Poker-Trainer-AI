import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { DecisionRecord, HandSnapshot } from '../types';
import { CardDisplay } from '../components/CardDisplay';

export const ReviewHandPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const store = useGameStore();

  const [filter, setFilter] = useState<'all' | 'decisions'>('decisions');
  const [selectedHandIndex, setSelectedHandIndex] = useState<number>(0);
  const [selectedDecisionIndex, setSelectedDecisionIndex] = useState<number>(0);

  const tournament = store.savedTournaments?.find(t => t.id === id);

  useEffect(() => {
    if (!tournament && store.savedTournaments.length === 0) {
      store.loadSavedTournaments();
    }
  }, [tournament, store]);

  if (!tournament) {
    return <div className="p-8 text-white">Loading tournament data...</div>;
  }

  // Find hands that have decisions
  const handsWithDecisions = new Set(tournament.playerDecisions.map(d => d.handNumber));
  
  const displayHands = filter === 'decisions' 
    ? tournament.hands.filter(h => handsWithDecisions.has(h.handNumber))
    : tournament.hands;

  const currentHand = displayHands[selectedHandIndex];
  
  // Find decisions for this hand
  const handDecisions = currentHand 
    ? tournament.playerDecisions.filter(d => d.handNumber === currentHand.handNumber)
    : [];

  const currentDecision = handDecisions[selectedDecisionIndex];

  const getRatingColor = (rating: string) => {
    switch(rating) {
      case 'optimal': case 'good': return 'text-green-400 bg-green-500/10 border-green-500/30';
      case 'acceptable': return 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30';
      default: return 'text-red-400 bg-red-500/10 border-red-500/30';
    }
  };

  return (
    <div className="h-screen w-screen bg-[#0a0a0a] flex flex-col text-white overflow-hidden">
      
      {/* Header */}
      <div className="h-16 bg-gray-900 border-b border-gray-800 flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/review')} className="text-gray-400 hover:text-white">
            ← Back
          </button>
          <h1 className="text-xl font-bold">Tournament Review</h1>
          <span className="text-gray-500 text-sm">| {new Date(tournament.date).toLocaleDateString()}</span>
        </div>
        <div className="flex bg-gray-800 rounded-lg p-1">
          <button 
            onClick={() => { setFilter('all'); setSelectedHandIndex(0); }}
            className={`px-4 py-1 text-sm rounded ${filter === 'all' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}
          >
            All Hands
          </button>
          <button 
            onClick={() => { setFilter('decisions'); setSelectedHandIndex(0); }}
            className={`px-4 py-1 text-sm rounded ${filter === 'decisions' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}
          >
            My Decisions
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        
        {/* Left Panel: Hand List */}
        <div className="w-80 bg-gray-900/50 border-r border-gray-800 overflow-y-auto shrink-0">
          {displayHands.map((hand, idx) => {
            const hasDecision = handsWithDecisions.has(hand.handNumber);
            const handDecs = tournament.playerDecisions.filter(d => d.handNumber === hand.handNumber);
            // Get worst rating for summary
            const hasMistake = handDecs.some(d => ['suboptimal', 'mistake', 'blunder'].includes(d.analysis?.rating || ''));
            
            return (
              <div 
                key={hand.handNumber}
                onClick={() => { setSelectedHandIndex(idx); setSelectedDecisionIndex(0); }}
                className={`p-4 border-b border-gray-800 cursor-pointer transition-colors ${
                  idx === selectedHandIndex ? 'bg-blue-900/30 border-l-4 border-l-blue-500' : 'hover:bg-gray-800'
                }`}
              >
                <div className="flex justify-between items-center mb-2">
                  <span className="font-bold">Hand #{hand.handNumber}</span>
                  {hasDecision && (
                    <span className={`w-3 h-3 rounded-full ${hasMistake ? 'bg-red-500' : 'bg-green-500'}`}></span>
                  )}
                </div>
                
                {/* Hero Hole Cards Summary */}
                <div className="flex gap-1">
                  {hand.players.find(p => p.id === 'player')?.holeCards.map((c, i) => (
                    <span key={i} className={`text-sm ${c.suit === 'hearts' || c.suit === 'diamonds' ? 'text-red-400' : 'text-gray-300'}`}>
                      {c.rank}
                      {c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : c.suit === 'clubs' ? '♣' : '♠'}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        {/* Main Area: Visual Playback & Analysis */}
        <div className="flex-1 flex flex-col bg-[#0f0f13] overflow-y-auto">
          {currentHand && currentDecision ? (
            <div className="p-8 max-w-5xl mx-auto w-full space-y-8">
              
              {/* Situation Header */}
              <div className="flex justify-between items-center bg-gray-900 border border-gray-800 p-6 rounded-xl">
                <div>
                  <h2 className="text-2xl font-bold capitalize text-blue-400 mb-1">{currentDecision.street}</h2>
                  <p className="text-gray-400">Pot: <span className="text-white font-mono">${currentDecision.gameState.pot}</span> | To Call: <span className="text-white font-mono">${currentDecision.gameState.toCall}</span></p>
                </div>
                
                {/* Timeline navigation within hand */}
                {handDecisions.length > 1 && (
                  <div className="flex gap-2">
                    {handDecisions.map((d, i) => (
                      <button 
                        key={i}
                        onClick={() => setSelectedDecisionIndex(i)}
                        className={`w-3 h-3 rounded-full ${i === selectedDecisionIndex ? 'bg-blue-500 ring-2 ring-blue-500/50' : 'bg-gray-600 hover:bg-gray-500'}`}
                        title={`Decision ${i+1}: ${d.street}`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Table State Visual */}
              <div className="bg-gray-900 border border-gray-800 p-8 rounded-xl flex flex-col items-center gap-8 relative overflow-hidden">
                {/* Felt background */}
                <div className="absolute inset-0 bg-green-900/20 pointer-events-none rounded-xl" style={{ backgroundImage: 'radial-gradient(circle, transparent 20%, #000 150%)' }}></div>
                
                {/* Community Cards */}
                <div className="z-10 text-center">
                  <span className="text-xs uppercase tracking-widest text-gray-500 mb-2 block">Community Cards</span>
                  <div className="flex gap-2 justify-center min-h-[96px]">
                    {currentDecision.gameState.communityCards.length > 0 ? (
                      currentDecision.gameState.communityCards.map((card, i) => (
                        <CardDisplay key={i} card={card} size="lg" />
                      ))
                    ) : (
                      <div className="text-gray-600 italic mt-4">Preflop (No community cards yet)</div>
                    )}
                  </div>
                </div>

                {/* Hero Cards */}
                <div className="z-10 text-center">
                  <span className="text-xs uppercase tracking-widest text-blue-400 mb-2 block">Your Cards</span>
                  <div className="flex gap-2 justify-center">
                    {currentDecision.gameState.holeCards.map((card, i) => (
                      <CardDisplay key={i} card={card} size="lg" />
                    ))}
                  </div>
                </div>
              </div>

              {/* Analysis Section */}
              {currentDecision.analysis && (
                <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden flex flex-col md:flex-row">
                  
                  {/* Left Col: The Action */}
                  <div className="p-6 border-b md:border-b-0 md:border-r border-gray-800 w-full md:w-1/3 flex flex-col justify-center bg-black/20">
                    <span className="text-gray-500 text-sm mb-1 uppercase tracking-wider">Your Action</span>
                    <div className="text-3xl font-black capitalize mb-4">
                      {currentDecision.action.action.replace('_', ' ')}
                      {currentDecision.action.amount > 0 && ` to $${currentDecision.action.amount}`}
                    </div>
                    
                    <div className={`inline-flex self-start px-3 py-1 rounded-full border text-sm font-bold uppercase tracking-wider ${getRatingColor(currentDecision.analysis.rating)}`}>
                      {currentDecision.analysis.rating} ({currentDecision.analysis.ratingScore}/100)
                    </div>
                  </div>

                  {/* Right Col: The Analysis */}
                  <div className="p-6 w-full md:w-2/3 flex flex-col gap-4">
                    <div className="flex justify-between items-start">
                      <span className="text-gray-500 text-sm uppercase tracking-wider block mb-1">Optimal Play</span>
                      <div className="text-xl font-bold text-green-400 capitalize">
                        {currentDecision.analysis.optimalAction.replace('_', ' ')}
                        {currentDecision.analysis.optimalAmount !== undefined && currentDecision.analysis.optimalAmount > 0 && ` to $${currentDecision.analysis.optimalAmount}`}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 my-2">
                      <div className="bg-black/30 p-3 rounded-lg border border-gray-800">
                        <span className="text-gray-500 text-xs block mb-1">Equity</span>
                        <span className="text-blue-400 font-bold font-mono">{(currentDecision.analysis.equity * 100).toFixed(1)}%</span>
                      </div>
                      <div className="bg-black/30 p-3 rounded-lg border border-gray-800">
                        <span className="text-gray-500 text-xs block mb-1">Pot Odds</span>
                        <span className="text-yellow-400 font-bold font-mono">{(currentDecision.analysis.potOdds * 100).toFixed(1)}%</span>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-gray-400 mb-2 uppercase tracking-wider">Explanation</h3>
                      <p className="text-gray-300 text-sm leading-relaxed">
                        {currentDecision.analysis.explanation}
                      </p>
                    </div>
                  </div>

                </div>
              )}

            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-gray-500 flex-col">
              <div className="text-4xl mb-4">🤷</div>
              <p>No decisions recorded for this hand.</p>
              <p className="text-sm mt-2">The hand was folded around or played automatically.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
