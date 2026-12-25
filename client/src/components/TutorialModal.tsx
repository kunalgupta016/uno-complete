import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, GraduationCap, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { UNO_THEMES } from '../themes/themes';
import { UnoCard } from './UnoCard';

const STEPS = [
  {
    title: '1. Objective of KunalCards',
    body: 'Be the first player to empty your hand! Each round, the winner scores points from the cards left in opponents’ hands. First player to reach 500 points wins the match.',
    cards: [
      { id: 't1', color: 'red' as const, value: '7' as const },
      { id: 't2', color: 'blue' as const, value: '5' as const },
      { id: 't3', color: 'green' as const, value: '2' as const },
    ],
  },
  {
    title: '2. Matching Colors & Numbers',
    body: 'On your turn, play a card that matches the top card on the Discard Pile by COLOR, NUMBER, or SYMBOL. Playable cards in your hand glow with a bright border.',
    cards: [
      { id: 't4', color: 'blue' as const, value: '9' as const },
      { id: 't5', color: 'blue' as const, value: '3' as const },
      { id: 't6', color: 'yellow' as const, value: '9' as const },
    ],
  },
  {
    title: '3. Special Action & Wild Cards',
    body: 'Skip (⊘) skips the next player. Reverse (⇄) flips turn direction (acts as Skip in 2-player). Draw Two (+2) forces the next player to draw 2 and lose their turn. Wild changes the active color. Wild +4 changes color and makes the next player draw 4 (but can be challenged!).',
    cards: [
      { id: 't7', color: 'red' as const, value: 'skip' as const },
      { id: 't8', color: 'green' as const, value: 'reverse' as const },
      { id: 't9', color: 'yellow' as const, value: 'draw2' as const },
      { id: 't10', color: 'wild' as const, value: 'wild' as const },
      { id: 't11', color: 'wild' as const, value: 'wild4' as const },
    ],
  },
  {
    title: '4. Drawing Cards (Play or Keep)',
    body: 'If you have no matching card, tap the Draw Pile to pick 1 card. If the card you draw is playable, you can choose PLAY CARD immediately or KEEP CARD and pass your turn.',
    cards: [{ id: 't12', color: 'green' as const, value: '8' as const }],
  },
  {
    title: '5. Calling “Last Card!” & Catch Penalty',
    body: 'When you are down to 2 cards (about to play your second-to-last) or 1 card, press the bright red LAST CARD! button (or press U on your keyboard). If you forget and an opponent catches you before the next turn, you draw +2 penalty cards!',
    cards: [{ id: 't13', color: 'red' as const, value: '1' as const }],
  },
  {
    title: '6. Scoring & Winning a Round',
    body: 'Numbers = face value (0–9). Skip, Reverse & Draw Two = 20 points each. Wild & Wild +4 = 50 points each. Clear your hand to win the round and climb the scoreboard!',
    cards: [
      { id: 't14', color: 'wild' as const, value: 'wild4' as const },
      { id: 't15', color: 'blue' as const, value: 'draw2' as const },
    ],
  },
];

export const TutorialModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { themeId } = useGameStore();
  const theme = UNO_THEMES[themeId];
  const [step, setStep] = useState(0);
  const current = STEPS[step];

  const handleFinish = () => {
    localStorage.setItem('uno_tutorial_done', 'true');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        key={step}
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-lg rounded-3xl p-6 border shadow-2xl"
        style={{
          background: theme.surfacePanel,
          borderColor: theme.tableAccent,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-wider opacity-75">
              UNO Tutorial • Step {step + 1} of {STEPS.length}
            </span>
          </div>
          <button
            onClick={handleFinish}
            className="text-xs font-semibold opacity-70 hover:opacity-100 flex items-center gap-1 cursor-pointer"
          >
            <span>Skip</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress dots */}
        <div className="flex gap-1.5 mb-5">
          {STEPS.map((_, idx) => (
            <div
              key={idx}
              className="h-1.5 flex-1 rounded-full transition-colors"
              style={{
                backgroundColor: idx <= step ? theme.tableAccent : 'rgba(255,255,255,0.15)',
              }}
            />
          ))}
        </div>

        {/* Visual Cards */}
        <div className="flex items-center justify-center gap-2 py-4 mb-4 rounded-2xl bg-black/25">
          {current.cards.map((c) => (
            <UnoCard key={c.id} card={c} size="sm" themeId={themeId} />
          ))}
        </div>

        <h2 className="font-display font-bold text-xl mb-2">{current.title}</h2>
        <p className="text-sm leading-relaxed mb-6" style={{ color: theme.textMuted }}>
          {current.body}
        </p>

        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold disabled:opacity-35 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              onClick={() => setStep((s) => s + 1)}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-display font-extrabold text-xs text-stone-950 cursor-pointer"
              style={{ backgroundColor: theme.tableAccent }}
            >
              Next
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleFinish}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-display font-extrabold text-xs text-stone-950 cursor-pointer"
              style={{ backgroundColor: theme.tableAccent }}
            >
              <CheckCircle2 className="w-4 h-4" />
              Start Playing!
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
