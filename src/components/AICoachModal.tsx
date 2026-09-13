import React, { useState, useEffect, useRef, useMemo } from 'react';
import { HandSnapshot, TournamentHistory, DecisionRecord } from '../types';
import { 
  formatHandForAI, 
  askGeminiCoach, 
  getStoredApiKey, 
  setStoredApiKey, 
  getStoredModel,
  setStoredModel,
  AVAILABLE_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  ChatMessage, 
  HandAIContext 
} from '../services/geminiService';
import { MarkdownRenderer } from './MarkdownRenderer';

interface AICoachModalProps {
  hand: HandSnapshot;
  tournament?: TournamentHistory | null;
  activeDecision?: DecisionRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export const AICoachModal: React.FC<AICoachModalProps> = ({
  hand,
  tournament,
  activeDecision,
  isOpen,
  onClose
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

  // Compute structured context for the current hand
  const handContext: HandAIContext = useMemo(() => {
    return formatHandForAI(hand, tournament, activeDecision);
  }, [hand, tournament, activeDecision]);

  // Reset or initialize when hand changes or modal opens
  useEffect(() => {
    if (isOpen) {
      setApiKey(getStoredApiKey());
      setSelectedModel(getStoredModel());
      setErrorMessage(null);
    }
  }, [isOpen, hand.handNumber]);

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
      const result = await askGeminiCoach({
        handContext,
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
    setStoredModel(selectedModel);
    setShowKeyConfig(false);
    setErrorMessage(null);
  };

  // Quick preset questions
  const quickPrompts = [
    { label: '🔍 Gesamte Hand analysieren', prompt: handContext.initialPrompt },
    { label: '🃏 Preflop: War mein Play optimal?', prompt: `War meine Preflop-Aktion mit ${handContext.heroCards} auf Position ${handContext.heroPosition} nach GTO und Turnier-Dynamik Standard, oder hätte ich folden/raisen sollen?` },
    { label: '💥 Flop & Turn Bet-Sizing', prompt: `Analysiere mein Bet-Sizing auf dem Flop und Turn. Wie viel Equity hatten wir, und welcher Einsatz hätte den maximalen Erwartungswert (EV) generiert?` },
    { label: '🎭 Gegner-Ranges & Bluffs', prompt: `Welche Hände repräsentieren die Gegner in dieser Handlinie realistisch? Gibt es hier verpasste Bluffs oder Value-Bets?` },
    { label: '⚖️ GTO vs. Exploit gegen Gegner', prompt: `Vergleiche die mathematische GTO-Lösung mit einem exploitiven Play gegen den Spielstil des Gegners in dieser Hand.` }
  ];

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md"
      style={{ padding: '16px' }}
      onClick={onClose}
    >
      <div 
        className="bg-gray-900 border border-gray-700/80 rounded-3xl shadow-2xl flex flex-col w-full max-w-4xl h-[90vh] overflow-hidden text-white relative animate-in fade-in zoom-in-95 duration-150"
        style={{ borderRadius: '24px' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div 
          className="flex items-center justify-between border-b border-gray-800 bg-gray-950/80 backdrop-blur-sm"
          style={{ padding: '14px 20px' }}
        >
          <div className="flex items-center gap-3">
            <div 
              className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-500 flex items-center justify-center text-xl shadow-lg shadow-purple-900/40 shrink-0"
              style={{ padding: '4px' }}
            >
              ✨
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-white tracking-wide">AI Poker Coach</h3>
                <span 
                  onClick={() => setShowKeyConfig(!showKeyConfig)}
                  style={{ padding: '2px 8px' }}
                  className="text-[10px] font-semibold bg-purple-950/80 hover:bg-purple-900 border border-purple-700/60 text-purple-300 rounded-full cursor-pointer transition-colors"
                  title="Modell oder API-Key ändern"
                >
                  {selectedModel === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash Lite' : selectedModel}
                </span>
                <span className="text-[11px] font-mono text-gray-400">
                  Hand #{hand.handNumber}
                </span>
              </div>
              <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                <span>Hero: <strong className="text-emerald-400 font-mono">{handContext.heroCards}</strong> ({handContext.heroPosition})</span>
                <span>•</span>
                <span>Board: <span className="text-amber-300 font-mono">{hand.communityCards.length ? hand.communityCards.map(c => `${c.rank}${c.suit[0]}`).join(' ') : 'Preflop'}</span></span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Copy Buttons */}
            <button
              onClick={() => copyToClipboard(handContext.handJson, 'Hand-JSON kopiert!')}
              style={{ padding: '6px 12px' }}
              className="bg-gray-800/90 hover:bg-gray-700 text-gray-300 hover:text-white rounded-xl text-xs font-semibold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Hand als JSON in die Zwischenablage kopieren"
            >
              <span>📋</span>
              <span className="hidden sm:inline">JSON</span>
            </button>

            <button
              onClick={() => copyToClipboard(`${handContext.handSummary}\n\nFrage:\n${handContext.initialPrompt}`, 'Prompt kopiert!')}
              style={{ padding: '6px 12px' }}
              className="bg-gray-800/90 hover:bg-gray-700 text-gray-300 hover:text-white rounded-xl text-xs font-semibold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Formatierten Poker-Coach Prompt für ChatGPT/Gemini kopieren"
            >
              <span>📝</span>
              <span className="hidden sm:inline">Prompt</span>
            </button>

            {/* API Key Config Toggle */}
            <button
              onClick={() => {
                setTempKeyInput(apiKey);
                setShowKeyConfig(!showKeyConfig);
              }}
              style={{ padding: '6px 12px' }}
              className={`rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                apiKey 
                  ? 'bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-300' 
                  : 'bg-amber-950/80 border-amber-600 text-amber-300 animate-pulse'
              }`}
              title="Gemini API Key & Modell einstellen"
            >
              <span>🔑</span>
              <span className="hidden sm:inline">{apiKey ? 'Key & Modell' : 'Key fehlt'}</span>
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              style={{ padding: '6px 10px', marginLeft: '4px' }}
              className="text-gray-400 hover:text-white rounded-xl hover:bg-gray-800 transition-colors text-base font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Copied Notification Pill */}
        {copiedStatus && (
          <div 
            style={{ padding: '6px 16px' }}
            className="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-emerald-600 text-white text-xs font-bold rounded-full shadow-xl animate-in fade-in slide-in-from-top-2 duration-150 flex items-center gap-1.5"
          >
            <span>✓</span> {copiedStatus}
          </div>
        )}

        {/* API Key & Model Config Drawer */}
        {showKeyConfig && (
          <div 
            style={{ padding: '14px 20px' }}
            className="bg-gray-950 border-b border-gray-800 space-y-3 animate-in slide-in-from-top duration-150"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-200">
                <span>⚙️ Gemini Einstellungen</span>
                <span className="text-[10px] text-gray-400 font-normal">
                  (Wird lokal in deinem Browser gespeichert)
                </span>
              </div>
              <a 
                href="https://aistudio.google.com/app/apikey" 
                target="_blank" 
                rel="noreferrer"
                className="text-xs text-purple-400 hover:text-purple-300 underline font-medium"
              >
                Kostenlosen Key auf Google AI Studio holen ↗
              </a>
            </div>

            {/* Model Selector */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400 font-semibold w-24 shrink-0">Modell:</span>
              <select
                value={selectedModel}
                onChange={(e) => {
                  const m = e.target.value;
                  setSelectedModel(m);
                  setStoredModel(m);
                }}
                style={{ padding: '8px 12px' }}
                className="flex-1 bg-gray-900 border border-gray-700 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500 font-medium cursor-pointer"
              >
                {AVAILABLE_GEMINI_MODELS.map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            
            {/* API Key Input */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400 font-semibold w-24 shrink-0">API-Key:</span>
              <div className="flex-1 relative flex items-center">
                <input
                  type={showKeyPassword ? 'text' : 'password'}
                  value={tempKeyInput}
                  onChange={(e) => setTempKeyInput(e.target.value)}
                  placeholder="Dein Gemini API-Key (z. B. AIzaSy... oder aus api.key)"
                  style={{ padding: '8px 70px 8px 12px' }}
                  className="w-full bg-gray-900 border border-gray-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyPassword(!showKeyPassword)}
                  style={{ padding: '3px 8px', right: '6px' }}
                  className="absolute text-[10px] text-gray-400 hover:text-white rounded bg-gray-800 cursor-pointer"
                >
                  {showKeyPassword ? 'Verstecken' : 'Zeigen'}
                </button>
              </div>

              <button
                onClick={handleSaveKey}
                style={{ padding: '8px 16px' }}
                className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer shadow"
              >
                Speichern
              </button>
              <button
                onClick={() => setShowKeyConfig(false)}
                style={{ padding: '8px 14px' }}
                className="bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs rounded-xl cursor-pointer"
              >
                Schließen
              </button>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {errorMessage && (
          <div 
            style={{ padding: '10px 20px' }}
            className="bg-rose-950/80 border-b border-rose-800/80 text-xs text-rose-200 flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <span>⚠️</span>
              <span>{errorMessage}</span>
            </div>
            <button 
              onClick={() => setErrorMessage(null)} 
              style={{ padding: '2px 8px' }}
              className="text-rose-400 hover:text-rose-100 text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Messages Scroll Body */}
        <div 
          className="flex-1 overflow-y-auto space-y-4"
          style={{ padding: '20px' }}
        >
          {/* Welcome & Quick Prompts if no messages yet */}
          {messages.length === 0 && (
            <div className="max-w-2xl mx-auto space-y-5" style={{ padding: '16px 0' }}>
              <div 
                className="bg-gradient-to-br from-purple-950/40 to-indigo-950/40 border border-purple-800/40 rounded-3xl text-center space-y-3 shadow-lg"
                style={{ padding: '24px 20px' }}
              >
                <div className="text-4xl">🤖</div>
                <h4 className="text-base font-black text-white">
                  Dein persönlicher Poker-Coach ist bereit
                </h4>
                <p className="text-xs text-gray-300 leading-relaxed max-w-lg mx-auto" style={{ margin: '8px auto' }}>
                  Stelle spezifische Fragen zu Hand #{hand.handNumber}. Der Coach hat vollen Zugriff auf deine Hole Cards, die Stacks in Big Blinds, gegnerische Bot-Profile und den genauen Straßenverlauf.
                </p>
              </div>

              <div className="space-y-2.5" style={{ marginTop: '16px' }}>
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block" style={{ marginBottom: '6px' }}>
                  Vorgeschlagene Fragen:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {quickPrompts.map((qp, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(qp.prompt)}
                      disabled={isLoading}
                      style={{ padding: '12px 14px' }}
                      className="text-left rounded-2xl bg-gray-800/70 hover:bg-gray-800 border border-gray-700/60 hover:border-purple-500/60 transition-all text-xs font-semibold text-gray-200 hover:text-white flex items-center justify-between group cursor-pointer shadow-sm"
                    >
                      <span className="pr-2">{qp.label}</span>
                      <span className="text-gray-500 group-hover:text-purple-400 transition-transform group-hover:translate-x-0.5 shrink-0">→</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Conversation Messages */}
          {messages.map((msg, i) => (
            <div 
              key={i} 
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              style={{ marginBottom: '14px' }}
            >
              {msg.role === 'model' && (
                <div 
                  style={{ padding: '6px' }}
                  className="w-8 h-8 rounded-xl bg-purple-900/60 border border-purple-700/60 flex items-center justify-center text-sm shrink-0 mt-0.5 shadow-sm"
                >
                  ✨
                </div>
              )}

              <div 
                style={{ padding: msg.role === 'user' ? '12px 16px' : '16px 20px' }}
                className={`max-w-[88%] rounded-2xl text-xs leading-relaxed ${
                  msg.role === 'user' 
                    ? 'bg-purple-600 text-white rounded-tr-sm shadow-md' 
                    : 'bg-gray-800/95 border border-gray-700/80 text-gray-200 rounded-tl-sm shadow-lg'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                ) : (
                  <div className="relative group">
                    <button
                      onClick={() => copyToClipboard(msg.text, 'Antwort kopiert!')}
                      style={{ padding: '3px 8px' }}
                      className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 bg-gray-700 hover:bg-gray-600 text-gray-300 hover:text-white rounded text-[10px] transition-all cursor-pointer shadow border border-gray-600"
                    >
                      Kopieren
                    </button>
                    {/* Render rich formatted markdown */}
                    <MarkdownRenderer content={msg.text} />
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div 
                  style={{ padding: '6px' }}
                  className="w-8 h-8 rounded-xl bg-gray-800 border border-gray-700 flex items-center justify-center text-sm shrink-0 mt-0.5 text-gray-300 font-bold shadow-sm"
                >
                  👤
                </div>
              )}
            </div>
          ))}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex gap-3 justify-start" style={{ marginBottom: '14px' }}>
              <div 
                style={{ padding: '6px' }}
                className="w-8 h-8 rounded-xl bg-purple-900/60 border border-purple-700/60 flex items-center justify-center text-sm shrink-0 animate-pulse"
              >
                ✨
              </div>
              <div 
                style={{ padding: '12px 18px' }}
                className="bg-gray-800/90 border border-gray-700/70 rounded-2xl rounded-tl-sm text-xs text-purple-300 flex items-center gap-2.5 shadow"
              >
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-purple-400 animate-ping" />
                <span>Coach analysiert Hand-Historie und berechnet optimale Ranges...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div 
          className="border-t border-gray-800 bg-gray-950/90"
          style={{ padding: '14px 20px' }}
        >
          <form 
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-end gap-2.5"
          >
            <div 
              style={{ padding: '8px 12px' }}
              className="flex-1 bg-gray-900 border border-gray-700/80 rounded-2xl focus-within:border-purple-500 focus-within:ring-1 focus-within:ring-purple-500 transition-all shadow-inner"
            >
              <textarea
                ref={inputRef}
                value={inputQuestion}
                onChange={(e) => setInputQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                rows={1}
                placeholder="Stelle eine spezifische Frage zu dieser Hand... (Enter zum Senden)"
                style={{ minHeight: '38px', padding: '4px' }}
                className="w-full bg-transparent text-xs text-white placeholder-gray-500 focus:outline-none resize-none max-h-32 leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={!inputQuestion.trim() || isLoading}
              style={{ padding: '12px 20px' }}
              className={`rounded-2xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow-lg ${
                inputQuestion.trim() && !isLoading
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-purple-950/50 hover:scale-105 active:scale-95'
                  : 'bg-gray-800 text-gray-500 cursor-not-allowed border border-gray-700/50'
              }`}
            >
              <span>Senden</span>
              <span>➔</span>
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] text-gray-500" style={{ marginTop: '8px', padding: '0 4px' }}>
            <span>Powered by {selectedModel === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash Lite' : selectedModel} • Kostenloses AI Studio Kontingent</span>
            <span>Umschalt + Enter für neue Zeile</span>
          </div>
        </div>

      </div>
    </div>
  );
};
