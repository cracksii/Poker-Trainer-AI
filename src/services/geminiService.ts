import { HandSnapshot, TournamentHistory, DecisionRecord, Card } from '../types';
import { suitSymbol } from '../engine/card';

// Local storage keys
const LOCAL_STORAGE_KEY = 'gemini_api_key';
const MODEL_STORAGE_KEY = 'gemini_model';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const AVAILABLE_GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite (Standard)' },
  { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash' },
  { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite' },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.0-flash-lite', name: 'Gemini 2.0 Flash Lite' },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
  { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
];

export function getStoredModel(): string {
  try {
    const fromStorage = localStorage.getItem(MODEL_STORAGE_KEY);
    if (fromStorage && fromStorage.trim()) {
      return fromStorage.trim();
    }
  } catch (e) {}
  return DEFAULT_GEMINI_MODEL;
}

export function setStoredModel(model: string): void {
  try {
    if (model && model.trim()) {
      localStorage.setItem(MODEL_STORAGE_KEY, model.trim());
    } else {
      localStorage.removeItem(MODEL_STORAGE_KEY);
    }
  } catch (e) {
    console.error('Failed to write model to localStorage', e);
  }
}

export function getStoredApiKey(): string {
  try {
    const fromStorage = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (fromStorage && fromStorage.trim()) {
      return fromStorage.trim();
    }
  } catch (e) {
    // Ignore localStorage access errors
  }

  // Fallback to compile-time injected key from api.key file
  if (typeof __FILE_API_KEY__ !== 'undefined' && __FILE_API_KEY__ && __FILE_API_KEY__.trim()) {
    return __FILE_API_KEY__.trim();
  }

  // Fallback to Vite env variable
  if (import.meta.env.VITE_GEMINI_API_KEY && import.meta.env.VITE_GEMINI_API_KEY.trim()) {
    return import.meta.env.VITE_GEMINI_API_KEY.trim();
  }

  return '';
}

export function setStoredApiKey(key: string): void {
  try {
    if (key && key.trim()) {
      localStorage.setItem(LOCAL_STORAGE_KEY, key.trim());
    } else {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  } catch (e) {
    console.error('Failed to write to localStorage', e);
  }
}

export function formatCard(c: Card): string {
  if (!c) return '??';
  return `${c.rank}${suitSymbol(c.suit)}`;
}

export function formatCards(cards: Card[]): string {
  if (!cards || !cards.length) return 'keine';
  return cards.map(formatCard).join(' ');
}

export interface HandAIContext {
  handSummary: string;
  handJson: string;
  handNumber: number;
  heroCards: string;
  heroPosition: string;
  initialPrompt: string;
}

export function formatHandForAI(
  hand: HandSnapshot,
  tournament?: TournamentHistory | null,
  targetDecision?: DecisionRecord | null
): HandAIContext {
  const bb = hand.blindLevel?.bigBlind || 50;
  const sb = hand.blindLevel?.smallBlind || 25;
  const ante = hand.blindLevel?.ante || 0;

  const hero = hand.players.find(p => p.id === 'human');
  const heroCards = hero && hero.holeCards?.length ? formatCards(hero.holeCards) : 'Unbekannt';

  const handDecisions = tournament?.playerDecisions?.filter(d => d.handNumber === hand.handNumber) || [];
  const heroDecision = targetDecision || handDecisions[0];
  const heroPos = heroDecision?.gameState?.position || 'Hero';

  const boardFlop = hand.communityCards.slice(0, 3);
  const boardTurn = hand.communityCards.slice(0, 4);
  const boardRiver = hand.communityCards.slice(0, 5);

  const streetNames = ['Preflop', 'Flop', 'Turn', 'River'] as const;

  // Build readable action log
  let actionLog = '';
  hand.actions.forEach((streetActions, idx) => {
    const sName = streetNames[idx] || `Street ${idx}`;
    let boardInfo = '';
    if (idx === 1 && boardFlop.length >= 3) boardInfo = ` [Board: ${formatCards(boardFlop)}]`;
    if (idx === 2 && boardTurn.length >= 4) boardInfo = ` [Board: ${formatCards(boardTurn)}]`;
    if (idx === 3 && boardRiver.length >= 5) boardInfo = ` [Board: ${formatCards(boardRiver)}]`;

    actionLog += `\n### ${sName}${boardInfo}:\n`;
    if (!streetActions || streetActions.length === 0) {
      actionLog += `- Keine Aktionen\n`;
    } else {
      streetActions.forEach(a => {
        const actor = hand.players.find(p => p.id === a.playerId)?.name || a.playerId;
        const amtStr = a.amount > 0 ? ` $${a.amount}` : '';
        actionLog += `- ${actor}: ${a.action.toUpperCase()}${amtStr}\n`;
      });
    }
  });

  // Winners info
  let showdownLog = '\n### Showdown & Ergebnis:\n';
  if (hand.winners && hand.winners.length > 0) {
    hand.winners.forEach(w => {
      const winnerPlayer = hand.players.find(p => p.id === w.playerId);
      const name = winnerPlayer?.name || w.playerId;
      const handRank = w.handEval?.rankName ? ` mit ${w.handEval.rankName}` : '';
      const cards = winnerPlayer?.holeCards?.length ? ` (${formatCards(winnerPlayer.holeCards)})` : '';
      showdownLog += `- Gewinner: ${name}${cards} gewinnt $${w.amount}${handRank}\n`;
    });
  } else {
    showdownLog += `- Kein Showdown verzeichnet\n`;
  }

  // Player Stacks & Roles
  let playerList = '';
  hand.players.forEach(p => {
    const isHero = p.id === 'human';
    const chipsInBB = (p.chips / bb).toFixed(1);
    const style = p.botStyle ? ` [Typ: ${p.botStyle}]` : '';
    const cards = p.holeCards?.length ? ` [Karten: ${formatCards(p.holeCards)}]` : '';
    playerList += `- ${p.name}${isHero ? ' (HERO / Nutzerspieler)' : ''}: $${p.chips} (${chipsInBB} BB)${style}${cards}\n`;
  });

  // Decision Analysis from Trainer
  let trainerFeedback = '';
  if (handDecisions.length > 0) {
    trainerFeedback = '\n### Vorheriges Trainer-Feedback (Heuristik):\n';
    handDecisions.forEach(d => {
      if (d.analysis) {
        trainerFeedback += `- Street: ${d.street.toUpperCase()} | Zug: ${d.action.action.toUpperCase()} (${d.action.amount ? '$' + d.action.amount : ''}) | Bewertung: ${d.analysis.rating.toUpperCase()} | Begründung: ${d.analysis.explanation}\n`;
      }
    });
  }

  const handSummary = `# POKER HAND REVIEW - Hand #${hand.handNumber}

## Rahmenbedingungen:
- Blinds: SB $${sb} / BB $${bb} ${ante > 0 ? `(Ante $${ante})` : ''}
- Hero Hole Cards: ${heroCards}
- Hero Position: ${heroPos}
- Gesamt-Community-Cards: ${formatCards(hand.communityCards)}

## Spieler & Stacks zu Beginn der Hand:
${playerList}

## Aktionsverlauf:${actionLog}
${showdownLog}
${trainerFeedback}
`;

  const exportData = {
    handNumber: hand.handNumber,
    blindLevel: { smallBlind: sb, bigBlind: bb, ante },
    communityCards: hand.communityCards,
    players: hand.players.map(p => ({
      id: p.id,
      name: p.id === 'human' ? `${p.name} (Hero)` : p.name,
      chips: p.chips,
      chipsInBB: Number((p.chips / bb).toFixed(1)),
      holeCards: p.holeCards,
      botStyle: p.botStyle
    })),
    actions: hand.actions,
    winners: hand.winners,
    decisions: handDecisions.map(d => ({
      street: d.street,
      action: d.action,
      rating: d.analysis?.rating,
      explanation: d.analysis?.explanation
    }))
  };

  const handJson = JSON.stringify(exportData, null, 2);

  const initialPrompt = `Bitte analysiere diese Hand aus Sicht von Hero (${heroCards} auf ${heroPos}):
1. Wie bewertest du Heros Entscheidungen auf den einzelnen Straßen (Preflop, Flop, Turn, River)?
2. Welche alternativen Spielzüge (GTO vs. Exploitative gegen diesen Gegnertyp) wären profitabler gewesen?
3. Welche Range repräsentieren die Gegner in dieser Handlinie und wie hätten wir optimal reagiert?`;

  return {
    handSummary,
    handJson,
    handNumber: hand.handNumber,
    heroCards,
    heroPosition: heroPos,
    initialPrompt
  };
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export async function askGeminiCoach(params: {
  handContext: HandAIContext;
  userMessage: string;
  chatHistory: ChatMessage[];
  apiKey?: string;
  model?: string;
}): Promise<{ text: string; modelUsed?: string; error?: string }> {
  const apiKey = (params.apiKey || getStoredApiKey()).trim();

  if (!apiKey) {
    return {
      text: '',
      error: 'Kein Gemini API-Key gefunden. Bitte trage deinen API-Key in den Einstellungen oder im AI-Fenster ein.'
    };
  }

  const systemInstruction = `Du bist ein Weltklasse-Poker-Stratege und GTO-/Exploitative-Coach für No-Limit Texas Hold'em Turniere.
Deine Aufgabe ist es, dem Spieler (Hero) tiefgründiges, mathematisch fundiertes und leicht verständliches Feedback zu der vorgelegten Hand zu geben.

Richtlinien für deine Antworten:
- Antworte immer auf Deutsch.
- Nutze strukturierte Markdown-Formatierung (Fettung, Listen, Zwischenüberschriften).
- WICHTIGE NOTATIONS-REGELN FÜR KARTEN & RANGES:
  * Verwende NIEMALS LaTeX-Math-Syntax wie $...$, \\spades, \\heartsuit, \\diamondsuit, \\clubsuit, \\sp oder \\sb.
  * Schreibe Spielkarten IMMER als einfachen Text mit echten Kartensymbolen: z. B. A♠, K♥, Q♦, J♣, 10♠, 7♦, 2♠ usw.
  * Schreibe Ranges und Holdings IMMER OHNE Dollarzeichen: z. B. AA, KK, QQ+, AKs, AJo, AA/KK (niemals $AA$ oder $AJo$).
  * Verwende das Dollarzeichen '$' AUSSCHLIESSLICH vor reinen Geldbeträgen / Chipmengen (z. B. $600 oder $450).
- Berücksichtige Stack-Tiefen in Big Blinds (z. B. 25 BB Push/Fold vs. 80 BB Deepstack).
- Analysiere Ranges, Pot Odds, Equity, Positionsvorteil und Board-Texturen.
- Beziehe den Gegnertyp (z. B. Rock, Shark, LAG, Calling Station) mit ein und erkläre ggf. den Unterschied zwischen GTO und Exploitative Play.
- Halte die Antworten prägnant, konstruktiv und lehrreich.`;

  // Default to Gemini 3.5 Flash Lite as requested, with graceful fallback
  const chosenModel = (params.model || getStoredModel() || DEFAULT_GEMINI_MODEL).trim();
  const candidateModels = [
    chosenModel,
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash-lite',
    'gemini-2.0-flash',
    'gemini-1.5-flash'
  ];
  const models = Array.from(new Set(candidateModels));

  // Construct request body with conversation history
  const contents: any[] = [];

  // First turn: include context + initial message
  if (!params.chatHistory || params.chatHistory.length === 0) {
    contents.push({
      role: 'user',
      parts: [
        {
          text: `Hier ist die Hand-Historie und das Hand-JSON für Hand #${params.handContext.handNumber}:\n\n` +
            `${params.handContext.handSummary}\n\n` +
            `\`\`\`json\n${params.handContext.handJson}\n\`\`\`\n\n` +
            `Frage zur Hand:\n${params.userMessage}`
        }
      ]
    });
  } else {
    // Append previous turns
    params.chatHistory.forEach((msg, idx) => {
      if (idx === 0) {
        // Prepend hand context to the very first user message
        contents.push({
          role: msg.role,
          parts: [
            {
              text: `Hier ist die Hand-Historie und das Hand-JSON für Hand #${params.handContext.handNumber}:\n\n` +
                `${params.handContext.handSummary}\n\n` +
                `\`\`\`json\n${params.handContext.handJson}\n\`\`\`\n\n` +
                `Frage zur Hand:\n${msg.text}`
            }
          ]
        });
      } else {
        contents.push({
          role: msg.role,
          parts: [{ text: msg.text }]
        });
      }
    });

    // Append current new message
    contents.push({
      role: 'user',
      parts: [{ text: params.userMessage }]
    });
  }

  let lastError = '';

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents: contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 2500
          }
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message = errorData.error?.message || `HTTP ${response.status} (${response.statusText})`;
        
        // If 404, try next model fallback
        if (response.status === 404) {
          lastError = `Modell ${model} nicht verfügbar: ${message}`;
          continue;
        }

        return {
          text: '',
          error: `Gemini API Fehler (${response.status}): ${message}`
        };
      }

      const data = await response.json();
      const candidate = data.candidates?.[0];
      const text = candidate?.content?.parts?.[0]?.text;

      if (!text) {
        return {
          text: '',
          error: 'Gemini hat eine leere Antwort zurückgegeben.'
        };
      }

      return { text, modelUsed: model };
    } catch (err: any) {
      lastError = err?.message || 'Netzwerkfehler';
    }
  }

  return {
    text: '',
    error: `Konnte keine Verbindung zu Gemini aufbauen: ${lastError}`
  };
}
