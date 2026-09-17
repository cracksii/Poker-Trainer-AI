import { HandSnapshot, TournamentHistory, DecisionRecord, Card } from '../types';
import { suitSymbol } from '../engine/card';
import { calculatePlayerPosition } from '../analysis/preflopMatrix';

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

export interface TournamentAIContext {
  tournamentId: string;
  tournamentDate: string;
  placement: string;
  totalHands: number;
  totalDecisions: number;
  accuracyScore: number;
  vpip: number;
  pfr: number;
  playedHandsRatio: number;
  threeBetRatio: number;
  cbetRatio: number;
  stealRatio: number;
  aggressionRatio: number;
  wtsd: number;
  wsd: number;
  tournamentSummary: string;
  tournamentJson: string;
  initialPrompt: string;
  historicalCount: number;
}

export function formatTournamentForAI(
  tournament: TournamentHistory,
  allTournaments: TournamentHistory[] = []
): TournamentAIContext {
  const hands = tournament.hands || [];
  const decisions = tournament.playerDecisions || [];
  const totalHands = hands.length;
  const totalDecisions = decisions.length;

  const optimal = decisions.filter(d => d.analysis?.rating === 'optimal').length;
  const good = decisions.filter(d => d.analysis?.rating === 'good').length;
  const acceptable = decisions.filter(d => d.analysis?.rating === 'acceptable').length;
  const suboptimal = decisions.filter(d => d.analysis?.rating === 'suboptimal').length;
  const mistake = decisions.filter(d => d.analysis?.rating === 'mistake').length;
  const blunder = decisions.filter(d => d.analysis?.rating === 'blunder').length;

  const accuracyScore = totalDecisions > 0 
    ? Math.round(decisions.reduce((acc, d) => acc + (d.analysis?.ratingScore || 70), 0) / totalDecisions)
    : 100;

  const streets = ['preflop', 'flop', 'turn', 'river'] as const;
  const streetStats = streets.map(street => {
    const streetDecs = decisions.filter(d => d.street === street);
    const streetOpt = streetDecs.filter(d => ['optimal', 'good'].includes(d.analysis?.rating || '')).length;
    const streetAcc = streetDecs.length > 0 ? Math.round((streetOpt / streetDecs.length) * 100) : null;
    return { street, total: streetDecs.length, optimal: streetOpt, accuracy: streetAcc };
  });

  // Calculate poker metrics
  let dealtHandsCount = 0;
  let playedHandsCount = 0;
  let vpipCount = 0;
  let pfrCount = 0;
  let threeBetOpportunities = 0;
  let threeBetCount = 0;
  let cbetOpportunities = 0;
  let cbetCount = 0;
  let stealOpportunities = 0;
  let stealCount = 0;
  let heroBetsAndRaises = 0;
  let heroCalls = 0;
  let heroShowdowns = 0;
  let heroShowdownsWon = 0;

  hands.forEach(hand => {
    const hero = hand.players.find(p => p.id === 'human');
    if (!hero || (hero.holeCards && hero.holeCards.length === 0)) return;
    dealtHandsCount++;

    const preActions = (hand.actions && hand.actions[0]) ? hand.actions[0] : [];
    const heroPreActions = preActions.filter(a => a.playerId === 'human');
    const foldedPreflop = heroPreActions.some(a => a.action === 'fold');
    if (!foldedPreflop) {
      playedHandsCount++;
    }

    const hasVoluntaryAction = heroPreActions.some(a => ['call', 'bet', 'raise', 'all_in'].includes(a.action));
    const hasRaise = heroPreActions.some(a => a.action === 'raise' || (a.action === 'all_in' && a.amount > 0));

    if (hasVoluntaryAction) vpipCount++;
    if (hasRaise) pfrCount++;

    // 3-Bet calculation
    const heroFirstActIdx = preActions.findIndex(a => a.playerId === 'human');
    if (heroFirstActIdx >= 0) {
      const priorRaises = preActions.slice(0, heroFirstActIdx).some(a => a.playerId !== 'human' && (a.action === 'raise' || (a.action === 'all_in' && a.amount > 0)));
      if (priorRaises) {
        threeBetOpportunities++;
        const heroFirstAct = preActions[heroFirstActIdx];
        if (heroFirstAct.action === 'raise' || (heroFirstAct.action === 'all_in' && heroFirstAct.amount > 0)) {
          threeBetCount++;
        }
      }
    }

    // Steal calculation (CO, BTN, SB when folded to Hero)
    const heroSeatIdx = hand.players.findIndex(p => p.id === 'human');
    if (heroSeatIdx >= 0) {
      const pos = calculatePlayerPosition(hand.dealerIndex, heroSeatIdx, hand.players.length);
      if (['CO', 'BTN', 'SB'].includes(pos) && heroFirstActIdx >= 0) {
        const priorActions = preActions.slice(0, heroFirstActIdx);
        const hadPriorAction = priorActions.some(a => a.action !== 'fold');
        if (!hadPriorAction) {
          stealOpportunities++;
          const heroFirstAct = preActions[heroFirstActIdx];
          if (heroFirstAct.action === 'raise' || (heroFirstAct.action === 'all_in' && heroFirstAct.amount > 0)) {
            stealCount++;
          }
        }
      }
    }

    // C-Bet calculation
    let lastRaiserId: string | null = null;
    for (const act of preActions) {
      if (act.action === 'raise' || (act.action === 'all_in' && act.amount > 0)) {
        lastRaiserId = act.playerId;
      }
    }
    if (lastRaiserId === 'human') {
      const flopActions = (hand.actions && hand.actions[1]) ? hand.actions[1] : [];
      if (flopActions.length > 0) {
        cbetOpportunities++;
        const heroFlopAct = flopActions.find(a => a.playerId === 'human');
        if (heroFlopAct && (heroFlopAct.action === 'bet' || heroFlopAct.action === 'raise' || (heroFlopAct.action === 'all_in' && heroFlopAct.amount > 0))) {
          cbetCount++;
        }
      }
    }

    // Postflop aggression
    (hand.actions || []).forEach((streetActions, sIdx) => {
      if (sIdx === 0) return;
      streetActions.filter(a => a.playerId === 'human').forEach(a => {
        if (a.action === 'bet' || a.action === 'raise') heroBetsAndRaises++;
        else if (a.action === 'call') heroCalls++;
      });
    });

    // Showdown check
    if (hand.communityCards && hand.communityCards.length === 5) {
      let heroFoldedAnywhere = false;
      (hand.actions || []).forEach(st => {
        if (st.some(a => a.playerId === 'human' && a.action === 'fold')) {
          heroFoldedAnywhere = true;
        }
      });
      if (!heroFoldedAnywhere) {
        heroShowdowns++;
        if (hand.winners && hand.winners.some(w => w.playerId === 'human')) {
          heroShowdownsWon++;
        }
      }
    }
  });

  const effectiveTotalHands = dealtHandsCount > 0 ? dealtHandsCount : totalHands;
  const playedHandsRatio = effectiveTotalHands > 0 ? Math.round((playedHandsCount / effectiveTotalHands) * 100) : 0;
  const vpip = effectiveTotalHands > 0 ? Math.round((vpipCount / effectiveTotalHands) * 100) : 0;
  const pfr = effectiveTotalHands > 0 ? Math.round((pfrCount / effectiveTotalHands) * 100) : 0;
  const threeBetRatio = threeBetOpportunities > 0 ? Math.round((threeBetCount / threeBetOpportunities) * 100) : 0;
  const cbetRatio = cbetOpportunities > 0 ? Math.round((cbetCount / cbetOpportunities) * 100) : 0;
  const stealRatio = stealOpportunities > 0 ? Math.round((stealCount / stealOpportunities) * 100) : 0;
  const aggressionRatio = heroCalls > 0 ? Number((heroBetsAndRaises / heroCalls).toFixed(1)) : heroBetsAndRaises;
  const wtsd = effectiveTotalHands > 0 ? Math.round((heroShowdowns / effectiveTotalHands) * 100) : 0;
  const wsd = heroShowdowns > 0 ? Math.round((heroShowdownsWon / heroShowdowns) * 100) : 0;

  // Key mistakes and blunders
  const criticalDecisions = decisions.filter(d => ['blunder', 'mistake'].includes(d.analysis?.rating || ''));
  const criticalSummaryList = criticalDecisions.slice(0, 10).map((d) => {
    const cards = d.gameState?.holeCards?.length ? formatCards(d.gameState.holeCards) : 'Unbekannt';
    const board = d.gameState?.communityCards?.length ? formatCards(d.gameState.communityCards) : 'keine';
    const actStr = `${d.action.action.toUpperCase()}${d.action.amount ? ` ($${d.action.amount})` : ''}`;
    const optStr = `${(d.analysis?.optimalAction || '').toUpperCase()}${d.analysis?.optimalAmount ? ` ($${d.analysis.optimalAmount})` : ''}`;
    return `- Hand #${d.handNumber} (${d.street.toUpperCase()}, Pos: ${d.gameState?.position || '?'}, Hand: ${cards}, Board: ${board}): Hero wählte ${actStr}, Optimal wäre ${optStr} gewesen (${d.analysis?.rating.toUpperCase()}). Notiz: ${d.analysis?.explanation || 'Keine Erklärung'}`;
  }).join('\n');

  // Multi-tournament historical comparison
  const pastTourneys = allTournaments.filter(t => t.id !== tournament.id);
  let historicalComparisonText = '';
  let historicalStatsObj: any = null;

  if (pastTourneys.length > 0) {
    let histTotalDecisions = 0;
    let histAccuracySum = 0;
    let histVpipSum = 0;
    let histPfrSum = 0;
    let histMistakesSum = 0;
    let validHistCount = 0;

    pastTourneys.forEach(pt => {
      const pDecs = pt.playerDecisions || [];
      if (pDecs.length === 0) return;
      validHistCount++;
      const pOpt = pDecs.filter(d => ['optimal', 'good'].includes(d.analysis?.rating || '')).length;
      const pAcc = Math.round((pOpt / pDecs.length) * 100);
      histAccuracySum += pAcc;
      histTotalDecisions += pDecs.length;

      const pMistakes = pDecs.filter(d => ['blunder', 'mistake'].includes(d.analysis?.rating || '')).length;
      histMistakesSum += pMistakes;

      // Approximate VPIP / PFR from actions
      let pHands = pt.hands?.length || 0;
      let pVpipCount = 0;
      let pPfrCount = 0;
      (pt.hands || []).forEach(h => {
        const pPre = (h.actions && h.actions[0]) ? h.actions[0] : [];
        const hPre = pPre.filter(a => a.playerId === 'human');
        if (hPre.some(a => ['call', 'bet', 'raise', 'all_in'].includes(a.action))) pVpipCount++;
        if (hPre.some(a => a.action === 'raise' || (a.action === 'all_in' && a.amount > 0))) pPfrCount++;
      });
      if (pHands > 0) {
        histVpipSum += Math.round((pVpipCount / pHands) * 100);
        histPfrSum += Math.round((pPfrCount / pHands) * 100);
      }
    });

    if (validHistCount > 0) {
      const avgAcc = Math.round(histAccuracySum / validHistCount);
      const avgVpip = Math.round(histVpipSum / validHistCount);
      const avgPfr = Math.round(histPfrSum / validHistCount);
      const avgMistakes = Number((histMistakesSum / validHistCount).toFixed(1));

      const accDiff = accuracyScore - avgAcc;
      const vpipDiff = vpip - avgVpip;
      const pfrDiff = pfr - avgPfr;

      historicalStatsObj = {
        pastTournamentsCount: pastTourneys.length,
        averageAccuracy: avgAcc,
        averageVpip: avgVpip,
        averagePfr: avgPfr,
        averageMistakesPerTournament: avgMistakes,
        placementsHistory: pastTourneys.map(t => t.finalPlacement)
      };

      historicalComparisonText = `
### Vergleich mit deinen bisherigen ${pastTourneys.length} Turnieren:
- **Genauigkeit (Accuracy):** Aktuell **${accuracyScore}%** vs. Historischer Durchschnitt **${avgAcc}%** (${accDiff >= 0 ? `+${accDiff}%` : `${accDiff}%`})
- **VPIP (Gespielte Hände):** Aktuell **${vpip}%** vs. Historischer Durchschnitt **${avgVpip}%** (${vpipDiff >= 0 ? `+${vpipDiff}%` : `${vpipDiff}%`})
- **PFR (Preflop Raises):** Aktuell **${pfr}%** vs. Historischer Durchschnitt **${avgPfr}%** (${pfrDiff >= 0 ? `+${pfrDiff}%` : `${pfrDiff}%`})
- **Fehler & Blunder:** Aktuell **${mistake + blunder}** vs. Historischer Durchschnitt **${avgMistakes}** pro Turnier
- **Bisherige Platzierungen:** ${pastTourneys.map(t => t.finalPlacement === 'DNF' ? 'DNF' : `${t.finalPlacement}.`).join(', ')}
`;
    }
  } else {
    historicalComparisonText = `
### Vergleich mit bisherigen Turnieren:
- Dies ist dein **erstes gespeichertes Turnier**. Alle hier ermittelten Werte dienen als Ausgangsbasis (Baseline) für zukünftige Turniervergleiche.
`;
  }

  const placementStr = tournament.finalPlacement === 'DNF' 
    ? 'DNF (Vorzeitig verlassen)' 
    : `${tournament.finalPlacement}. Platz`;

  const tournamentSummary = `
# Turnier-Zusammenfassung & Leistungsprofil
- **Turnier-ID:** ${tournament.id}
- **Datum:** ${new Date(tournament.date).toLocaleString('de-DE')}
- **Endplatzierung:** ${placementStr}
- **Gespielte Hände:** ${totalHands} (davon ${playedHandsCount} aktiv gespielt = ${playedHandsRatio}%)
- **Entscheidungen gesamt:** ${totalDecisions}
- **Overall Accuracy Score:** ${accuracyScore}%

## Entscheidungs-Qualität:
- Optimal: ${optimal} (${totalDecisions > 0 ? Math.round((optimal / totalDecisions) * 100) : 0}%)
- Gut: ${good} (${totalDecisions > 0 ? Math.round((good / totalDecisions) * 100) : 0}%)
- Akzeptabel: ${acceptable} (${totalDecisions > 0 ? Math.round((acceptable / totalDecisions) * 100) : 0}%)
- Suboptimal: ${suboptimal} (${totalDecisions > 0 ? Math.round((suboptimal / totalDecisions) * 100) : 0}%)
- Fehler (Mistake): ${mistake}
- Grobe Fehler (Blunder): ${blunder}

## Street-by-Street Accuracy:
${streetStats.map(s => `- **${s.street.toUpperCase()}:** ${s.accuracy !== null ? `${s.accuracy}%` : 'Keine Aktionen'} (${s.optimal}/${s.total} optimal/gut)`).join('\n')}

## Poker-Kennzahlen & Stil:
- **VPIP:** ${vpip}% | **PFR:** ${pfr}% (Preflop Gap: ${vpip - pfr}%)
- **3-Bet Ratio:** ${threeBetRatio}% (${threeBetCount}/${threeBetOpportunities} Chancen)
- **C-Bet Ratio:** ${cbetRatio}% (${cbetCount}/${cbetOpportunities} Chancen)
- **Steal Ratio:** ${stealRatio}% (${stealCount}/${stealOpportunities} Chancen)
- **Postflop Aggression Factor (AF):** ${aggressionRatio} (${heroBetsAndRaises} Bets/Raises zu ${heroCalls} Calls)
- **Went to Showdown (WTSD):** ${wtsd}% | **Won at Showdown (W$SD):** ${wsd}%
${historicalComparisonText}

## Kritische Fehler & Blunder im Turnier:
${criticalSummaryList || 'Keine signifikanten Fehler oder Blunder in diesem Turnier! Exzellent gespielt.'}
`;

  const exportData = {
    tournamentId: tournament.id,
    date: tournament.date,
    placement: placementStr,
    handsCount: totalHands,
    decisionsCount: totalDecisions,
    accuracyScore,
    stats: {
      vpip,
      pfr,
      playedHandsRatio,
      threeBetRatio,
      cbetRatio,
      stealRatio,
      aggressionRatio,
      wtsd,
      wsd
    },
    qualityBreakdown: { optimal, good, acceptable, suboptimal, mistake, blunder },
    streetStats,
    criticalDecisionsCount: criticalDecisions.length,
    historicalComparison: historicalStatsObj
  };

  const tournamentJson = JSON.stringify(exportData, null, 2);

  const initialPrompt = `Bitte erstelle eine tiefgründige, ganzheitliche Analyse meines Gameplays in diesem Turnier:
1. 🌟 **Stärken (Was mache ich sehr gut?):** Wo zeige ich Disziplin, hohe Genauigkeit und profitable Entscheidungen?
2. ⚠️ **Schwachstellen & Leaks (Verhaltensmuster & Fehler):** Welche systematischen Muster fallen dir auf (z. B. Preflop-Disziplin, Postflop-Sizing, Passivität auf Turn/River, Overcalling vs. Overfolding)? Beziehe dich dabei auch auf die konkreten Fehler/Blunder des Turniers.
3. 📈 **Entwicklung & Einordnung im Vergleich zu früheren Turnieren:** Wie ordnet sich dieses Turnier in meinen allgemeinen Spielstil ein? Welche Trends erkennst du bei Genauigkeit, Aggression und Fehleranzahl?
4. 🎯 **Konkreter Aktionsplan:** Was sind die 2-3 wichtigsten strategischen Anpassungen, die ich in meinem nächsten Turnier sofort umsetzen sollte?`;

  return {
    tournamentId: tournament.id,
    tournamentDate: tournament.date,
    placement: placementStr,
    totalHands,
    totalDecisions,
    accuracyScore,
    vpip,
    pfr,
    playedHandsRatio,
    threeBetRatio,
    cbetRatio,
    stealRatio,
    aggressionRatio,
    wtsd,
    wsd,
    tournamentSummary,
    tournamentJson,
    initialPrompt,
    historicalCount: pastTourneys.length
  };
}

export async function askTournamentAICoach(params: {
  tournamentContext: TournamentAIContext;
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

  const systemInstruction = `Du bist ein Weltklasse-Poker-Stratege, Head Coach und Experte für No-Limit Texas Hold'em Turniere und Leak-Busting.
Deine Aufgabe ist es, dem Spieler (Hero) eine professionelle, tiefgründige Analyse seiner Leistung über das gesamte Turnier hinweg zu geben und ihn im Vergleich zu seiner bisherigen Historie einzuordnen.

Richtlinien für deine Analyse & Antworten:
- Antworte immer auf Deutsch.
- Nutze strukturierte Markdown-Formatierung mit klaren Abschnitten:
  1. 🌟 **Stärken (Was macht Hero sehr gut?):** Betone positive Muster, Disziplin, hohe Trefferquoten auf bestimmten Straßen oder gute Aggression.
  2. ⚠️ **Schwachstellen, Leaks & Verhaltensmuster:** Fokussiere dich auf systematische Muster (z. B. Passivität auf Turn/River, Overcalling, unpassende Bet-Sizes, Preflop-Tightness/Looseness) und ziehe dazu die konkreten Fehler/Blunder des Turniers heran.
  3. 📈 **Vergleich mit früheren Turnieren & Spielstil-Entwicklung:** Ordne Hero im Vergleich zu seinen historischen Daten ein (Accuracy, VPIP, PFR, Aggression). Hebe Verbesserungen oder Rückschritte hervor.
  4. 🎯 **Konkreter Aktionsplan:** 2 bis 3 praxistaugliche Regeln für das nächste Turnier.
- WICHTIGE NOTATIONS-REGELN FÜR KARTEN & RANGES:
  * Verwende NIEMALS LaTeX-Math-Syntax wie $...$, \\spades, \\heartsuit, \\diamondsuit, \\clubsuit, \\sp oder \\sb.
  * Schreibe Spielkarten IMMER als einfachen Text mit echten Symbolen: z. B. A♠, K♥, Q♦, J♣, 10♠ usw.
  * Schreibe Ranges und Holdings IMMER OHNE Dollarzeichen: z. B. AA, KK, QQ+, AKs, AJo (niemals $AA$).
  * Verwende das Dollarzeichen '$' AUSSCHLIESSLICH vor reinen Geldbeträgen / Chipmengen ($600, $450).
- Sei ermutigend, aber ehrlich, präzise und taktisch fundiert.`;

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

  const contents: any[] = [];

  if (!params.chatHistory || params.chatHistory.length === 0) {
    contents.push({
      role: 'user',
      parts: [
        {
          text: `Hier ist die vollständige Turnier-Zusammenfassung und das Turnier-JSON:\n\n` +
            `${params.tournamentContext.tournamentSummary}\n\n` +
            `\`\`\`json\n${params.tournamentContext.tournamentJson}\n\`\`\`\n\n` +
            `Auftrag an dich als Coach:\n${params.userMessage}`
        }
      ]
    });
  } else {
    params.chatHistory.forEach((msg, idx) => {
      if (idx === 0) {
        contents.push({
          role: msg.role,
          parts: [
            {
              text: `Hier ist die vollständige Turnier-Zusammenfassung und das Turnier-JSON:\n\n` +
                `${params.tournamentContext.tournamentSummary}\n\n` +
                `\`\`\`json\n${params.tournamentContext.tournamentJson}\n\`\`\`\n\n` +
                `Frage zum Turnier:\n${msg.text}`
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
            maxOutputTokens: 3500
          }
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message = errorData.error?.message || `HTTP ${response.status} (${response.statusText})`;
        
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

