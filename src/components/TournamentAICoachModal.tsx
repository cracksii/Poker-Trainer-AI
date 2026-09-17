import React, { useState, useEffect, useRef, useMemo } from 'react';
import { TournamentHistory } from '../types';
import { 
  formatTournamentForAI, 
  askTournamentAICoach, 
  getStoredApiKey, 
  setStoredApiKey, 
  getStoredModel, 
  setStoredModel, 
  AVAILABLE_GEMINI_MODELS, 
  ChatMessage, 
  TournamentAIContext 
} from '../services/geminiService';
import { MarkdownRenderer } from './MarkdownRenderer';

interface TournamentAICoachModalProps {
  tournament: TournamentHistory;
  allTournaments?: TournamentHistory[];
  isOpen: boolean;
  onClose: () => void;
  initialSummary?: string | null;
}

export const TournamentAICoachModal: React.FC<TournamentAICoachModalProps> = ({
  tournament,
  allTournaments = [],
  isOpen,
  onClose,
  initialSummary = null
}) => {
  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey());
  const [selectedModel, setSelectedModel] = useState<string>(() => getStoredModel());
  const [modelUsed, setModelUsed] = useState<string>('');
  const [showKeyConfig, setShowKeyConfig] = useState<boolean>(false);
  const [tempKeyInput, setTempKeyInput] = useState<string>('');
  const [showKeyPassword, setShowKeyPassword] = useState<boolean>(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputQuestion, setInputQuestion] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedStatus, setCopiedStatus] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Compute structured context for the tournament
  const tournamentContext: TournamentAIContext = useMemo(() => {
    return formatTournamentForAI(tournament, allTournaments);
  }, [tournament, allTournaments]);

  // Reset or initialize messages when modal opens or tournament changes
  useEffect(() => {
    if (isOpen) {
      setApiKey(getStoredApiKey());
      setSelectedModel(getStoredModel());
      setErrorMessage(null);

      // If we already have an initial summary from the card, prefill as first AI message
      if (initialSummary && initialSummary.trim()) {
        setMessages([
          { role: 'user', text: tournamentContext.initialPrompt },
          { role: 'model', text: initialSummary.trim() }
        ]);
      } else if (messages.length === 0) {
        // Automatically request initial analysis
        handleSendMessage(tournamentContext.initialPrompt);
      }
    }
  }, [isOpen, tournament.id]);

  // Scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  if (!isOpen) return null;

  const handleSendMessage = async (customPrompt?: string) => {
    const question = (customPrompt || inputQuestion).trim();
    if (!question || isLoading) return;

    const currentKey = apiKey.trim() || getStoredApiKey();
    if (!currentKey) {
      setShowKeyConfig(true);
      setErrorMessage('Bitte hinterlege zuerst deinen Gemini API-Key.');
      return;
    }

    setErrorMessage(null);
    const newChatHistory: ChatMessage[] = [...messages, { role: 'user', text: question }];
    setMessages(newChatHistory);
    if (!customPrompt) setInputQuestion('');
    setIsLoading(true);

    try {
      const result = await askTournamentAICoach({
        tournamentContext,
        userMessage: question,
        chatHistory: messages,
        apiKey: currentKey,
        model: selectedModel
      });

      if (result.error) {
        setErrorMessage(result.error);
        if (result.error.toLowerCase().includes('api-key') || result.error.includes('403') || result.error.includes('400')) {
          setShowKeyConfig(true);
        }
      } else if (result.text) {
        if (result.modelUsed) setModelUsed(result.modelUsed);
        setMessages([...newChatHistory, { role: 'model', text: result.text }]);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unerwarteter Fehler bei der Kommunikation mit Gemini.');
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStatus(label);
    setTimeout(() => setCopiedStatus(null), 2500);
  };

  const handleSaveKey = () => {
    const cleanKey = tempKeyInput.trim();
    setStoredApiKey(cleanKey);
    setApiKey(cleanKey);
    setShowKeyConfig(false);
    setErrorMessage(null);
  };

  const handleSaveModel = (newModel: string) => {
    setSelectedModel(newModel);
    setStoredModel(newModel);
  };

  const quickPrompts = [
    { label: '🌟 Meine Stärken', prompt: 'Was habe ich in diesem Turnier besonders gut gemacht? Welche Entscheidungen waren mathematisch und strategisch hervorragend?' },
    { label: '⚠️ Größte Leaks & Muster', prompt: 'Welche wiederkehrenden Leaks und systematischen Fehlerquellen fallen dir in diesem Turnier auf? Analysiere insbesondere meine Blunders und Mistakes.' },
    { label: '📈 Historischer Spielstil-Vergleich', prompt: 'Wie ordnet sich meine Leistung im Vergleich zu meinen vorherigen Turnieren ein? Verbessere ich mich bei Aggression, Preflop-Disziplin oder Accuracy?' },
    { label: '🎯 3 Trainings-Empfehlungen', prompt: 'Gib mir genau 3 konkrete, praxisnahe Verhaltensregeln, die ich für mein nächstes Turnier sofort verinnerlichen soll.' }
  ];

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md"
      style={{ padding: '16px' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="bg-gray-900 border border-gray-700/80 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden max-h-[92vh] animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div 
          className="bg-gradient-to-r from-gray-900 via-indigo-950/70 to-purple-950/60 border-b border-gray-800 flex items-center justify-between"
          style={{ padding: '14px 20px' }}
        >
          <div className="flex items-center gap-3">
            <div 
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xl shadow-md shrink-0"
            >
              🏆
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white tracking-wide">
                  Gemini Tournament AI Coach
                </h3>
                <span 
                  style={{ padding: '2px 8px' }}
                  className="bg-purple-950/90 text-purple-300 text-[10px] font-bold rounded-full border border-purple-800/80"
                >
                  {modelUsed || selectedModel}
                </span>
              </div>
              <p className="text-xs text-gray-300 flex items-center gap-2 flex-wrap" style={{ marginTop: '2px' }}>
                <span className="font-semibold text-white">Platz: {tournamentContext.placement}</span>
                <span>•</span>
                <span className="text-emerald-400 font-bold">{tournamentContext.accuracyScore}% Accuracy</span>
                <span>•</span>
                <span>{tournamentContext.totalHands} Hände</span>
                <span>•</span>
                <span>{tournamentContext.totalDecisions} Decisions</span>
                <span>•</span>
                <span className="text-indigo-300 font-medium">
                  {tournamentContext.historicalCount > 0 
                    ? `Vergleich mit ${tournamentContext.historicalCount} vorherigen Turnieren` 
                    : 'Erstes Turnier (Baseline)'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowKeyConfig(!showKeyConfig)}
              style={{ padding: '6px 12px' }}
              className="bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-gray-700 cursor-pointer"
              title="API-Key & Modell konfigurieren"
            >
              <span>🔑</span>
              <span>Key & Modell</span>
            </button>
            <button
              onClick={onClose}
              style={{ padding: '6px 10px' }}
              className="text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg text-sm font-bold transition-colors cursor-pointer"
              title="Schließen"
            >
              ✕
            </button>
          </div>
        </div>

        {/* API Key / Model Drawer */}
        {showKeyConfig && (
          <div 
            className="bg-gray-950/95 border-b border-purple-900/60 flex flex-col gap-3 animate-in slide-in-from-top duration-150 text-xs"
            style={{ padding: '14px 20px' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-purple-300">Gemini Konfiguration</span>
              <span className="text-[11px] text-gray-400">Wird sicher lokal im Browser gespeichert</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Model selection */}
              <div>
                <label className="block text-[11px] font-bold text-gray-300 mb-1">KI-Modell:</label>
                <select
                  value={selectedModel}
                  onChange={(e) => handleSaveModel(e.target.value)}
                  style={{ padding: '6px 10px' }}
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500 cursor-pointer"
                >
                  {AVAILABLE_GEMINI_MODELS.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              {/* API Key input */}
              <div>
                <label className="block text-[11px] font-bold text-gray-300 mb-1">Gemini API-Key:</label>
                <div className="flex items-center gap-2">
                  <input
                    type={showKeyPassword ? 'text' : 'password'}
                    placeholder="AIzaSy..."
                    defaultValue={apiKey}
                    onChange={(e) => setTempKeyInput(e.target.value)}
                    style={{ padding: '6px 10px' }}
                    className="flex-1 bg-gray-900 border border-gray-700 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeyPassword(!showKeyPassword)}
                    style={{ padding: '6px 10px' }}
                    className="bg-gray-800 text-gray-400 hover:text-white rounded-lg cursor-pointer"
                    title={showKeyPassword ? 'Verstecken' : 'Anzeigen'}
                  >
                    {showKeyPassword ? '🙈' : '👁️'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    style={{ padding: '6px 12px' }}
                    className="bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-lg cursor-pointer transition-colors"
                  >
                    Speichern
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick Prompts Bar */}
        <div 
          className="bg-gray-900/90 border-b border-gray-800 flex items-center gap-2 overflow-x-auto"
          style={{ padding: '8px 20px' }}
        >
          <span className="text-[11px] uppercase font-bold text-gray-400 shrink-0">
            Schnellfragen:
          </span>
          <div className="flex items-center gap-1.5 flex-nowrap">
            {quickPrompts.map((qp, idx) => (
              <button
                key={idx}
                disabled={isLoading}
                onClick={() => handleSendMessage(qp.prompt)}
                style={{ padding: '4px 10px' }}
                className="bg-gray-800 hover:bg-purple-900/50 hover:text-purple-200 text-gray-300 rounded-full text-xs font-semibold whitespace-nowrap transition-colors border border-gray-700/60 disabled:opacity-50 cursor-pointer"
              >
                {qp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Message Stream */}
        <div 
          className="flex-1 overflow-y-auto space-y-4 bg-gray-950/60"
          style={{ padding: '20px' }}
        >
          {messages.length === 0 && !isLoading && !errorMessage && (
            <div 
              className="text-center py-12 flex flex-col items-center justify-center text-gray-400"
              style={{ padding: '40px 20px' }}
            >
              <div className="text-4xl mb-3">🧠</div>
              <h4 className="text-base font-bold text-white mb-1">Turnier-Analyse bereit</h4>
              <p className="text-xs max-w-md text-gray-400 mb-4 leading-relaxed">
                Der AI-Coach analysiert deine Stärken, wiederkehrende Leaks, Fehlentscheidungen und deinen Fortschritt im Vergleich zu deinen vorherigen Turnieren.
              </p>
              <button
                onClick={() => handleSendMessage(tournamentContext.initialPrompt)}
                style={{ padding: '8px 18px' }}
                className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl text-xs shadow-lg transition-all cursor-pointer"
              >
                🚀 Vollständige Turnier-Analyse starten
              </button>
            </div>
          )}

          {messages.map((msg, idx) => {
            const isModel = msg.role === 'model';
            return (
              <div 
                key={idx} 
                className={`flex gap-3 ${isModel ? 'items-start' : 'justify-end'}`}
              >
                {isModel && (
                  <div 
                    className="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center text-sm shadow-md shrink-0"
                    style={{ marginTop: '2px' }}
                  >
                    🤖
                  </div>
                )}

                <div 
                  className={`rounded-2xl shadow-md transition-all text-xs leading-relaxed max-w-[88%] ${
                    isModel 
                      ? 'bg-gray-900 border border-gray-800 text-gray-200' 
                      : 'bg-gradient-to-r from-purple-700 to-indigo-700 text-white font-medium self-end'
                  }`}
                  style={{ padding: '12px 16px' }}
                >
                  {isModel ? (
                    <div>
                      <div className="flex items-center justify-between mb-2 border-b border-gray-800/80 pb-1 text-[11px] text-gray-400 font-semibold">
                        <span className="flex items-center gap-1.5 text-purple-300">
                          <span>✨</span>
                          <span>Turnier Coach</span>
                        </span>
                        <button
                          onClick={() => copyToClipboard(msg.text, `msg_${idx}`)}
                          className="hover:text-white transition-colors cursor-pointer text-[10px]"
                        >
                          {copiedStatus === `msg_${idx}` ? '✓ Kopiert' : '📋 Kopieren'}
                        </button>
                      </div>
                      <MarkdownRenderer content={msg.text} />
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex gap-3 items-start animate-pulse">
              <div 
                className="w-8 h-8 rounded-xl bg-purple-700 flex items-center justify-center text-sm shadow shrink-0"
                style={{ marginTop: '2px' }}
              >
                🤖
              </div>
              <div 
                className="bg-gray-900 border border-gray-800 rounded-2xl text-xs text-purple-300 flex items-center gap-2"
                style={{ padding: '12px 18px' }}
              >
                <div className="w-3.5 h-3.5 border-2 border-purple-400 border-t-transparent rounded-full animate-spin"></div>
                <span>Coach analysiert alle Hände, Muster und Historien...</span>
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div 
              className="bg-rose-950/60 border border-rose-800/80 rounded-xl text-xs text-rose-300 flex items-start gap-2.5"
              style={{ padding: '12px 16px' }}
            >
              <span className="text-base shrink-0">⚠️</span>
              <div className="flex-1">
                <div className="font-bold text-rose-200 mb-0.5">Hinweis / Fehler</div>
                <div>{errorMessage}</div>
              </div>
              <button 
                onClick={() => setErrorMessage(null)}
                className="text-rose-400 hover:text-white text-xs cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Action and Copy Toolbar */}
        <div 
          className="bg-gray-900/90 border-t border-gray-800 flex items-center justify-between flex-wrap gap-2"
          style={{ padding: '8px 20px' }}
        >
          <div className="flex items-center gap-2">
            <button
              onClick={() => copyToClipboard(tournamentContext.tournamentJson, 'json')}
              style={{ padding: '4px 10px' }}
              className="bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-gray-700 cursor-pointer"
            >
              <span>{copiedStatus === 'json' ? '✓' : '📥'}</span>
              <span>{copiedStatus === 'json' ? 'Turnier JSON kopiert' : 'Turnier JSON'}</span>
            </button>
            <button
              onClick={() => copyToClipboard(tournamentContext.tournamentSummary, 'summary')}
              style={{ padding: '4px 10px' }}
              className="bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-gray-700 cursor-pointer"
            >
              <span>{copiedStatus === 'summary' ? '✓' : '📋'}</span>
              <span>{copiedStatus === 'summary' ? 'Zusammenfassung kopiert' : 'Turnier-Prompt kopieren'}</span>
            </button>
          </div>

          <div className="text-[11px] text-gray-400">
            Drücke <kbd className="bg-gray-800 px-1 py-0.5 rounded text-gray-300 font-mono">Enter</kbd> zum Senden, <kbd className="bg-gray-800 px-1 py-0.5 rounded text-gray-300 font-mono">Shift+Enter</kbd> für neue Zeile
          </div>
        </div>

        {/* Input Bar */}
        <div 
          className="bg-gray-900 border-t border-gray-800/80"
          style={{ padding: '14px 20px' }}
        >
          <div className="flex items-end gap-2.5">
            <textarea
              ref={inputRef}
              rows={2}
              value={inputQuestion}
              onChange={(e) => setInputQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="Frage den AI-Coach etwas Spezifisches zu deinem gesamten Turnier, deinen Leaks oder deiner Entwicklung..."
              disabled={isLoading}
              style={{ padding: '10px 14px' }}
              className="flex-1 bg-gray-950 border border-gray-700 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 resize-none leading-relaxed"
            />
            <button
              onClick={() => handleSendMessage()}
              disabled={isLoading || !inputQuestion.trim()}
              style={{ padding: '10px 20px' }}
              className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs shadow-lg transition-all flex items-center gap-1.5 shrink-0 h-[42px] cursor-pointer"
            >
              <span>Senden</span>
              <span>🚀</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
