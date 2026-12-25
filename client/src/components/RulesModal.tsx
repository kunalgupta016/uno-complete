import React from 'react';
import { motion } from 'framer-motion';
import { BookOpen, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { UNO_THEMES } from '../themes/themes';

export const RulesModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { themeId } = useGameStore();
  const theme = UNO_THEMES[themeId];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-3xl p-6 border shadow-2xl"
        style={{
          background: theme.surfacePanel,
          borderColor: theme.surfaceBorder,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5" style={{ color: theme.tableAccent }} />
            <h2 className="font-display font-bold text-xl">Official KunalCards Rules</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs sm:text-sm leading-relaxed" style={{ color: theme.textMuted }}>
          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              1. The 108-Card Deck & Setup
            </h3>
            <p>
              Each player is dealt 7 cards. The top card of the Draw Pile is flipped to start the
              Discard Pile. If a <strong>Wild Draw Four</strong> is flipped first, it is returned and
              reshuffled.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              2. Matching & Drawing
            </h3>
            <p>
              Match the top discard card by <strong>color</strong>, <strong>number</strong>, or{' '}
              <strong>symbol</strong>. If you can’t (or choose not to) play, draw 1 card. If that
              drawn card is playable, you may play it immediately or keep it and pass.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              3. Action & Wild Cards
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Skip (⊘)</strong>: Next player loses their turn.
              </li>
              <li>
                <strong>Reverse (⇄)</strong>: Reverses play direction. In a <strong>2-player</strong>{' '}
                game, Reverse acts as Skip!
              </li>
              <li>
                <strong>Draw Two (+2)</strong>: Next player draws 2 cards and loses their turn.
              </li>
              <li>
                <strong>Wild</strong>: Play on anything and choose the next active color.
              </li>
              <li>
                <strong>Wild Draw Four (+4) &amp; Challenge</strong>: Changes the active color and
                targets the next player with +4. Officially, you should only play +4 if you hold{' '}
                <em>no cards matching the current active color</em> (you may bluff, though!). The
                next player can choose:
                <ul className="list-disc pl-5 mt-1 space-y-0.5 opacity-95">
                  <li>
                    <strong>Accept (+4):</strong> Draw 4 cards from the Draw Pile and lose your turn.
                  </li>
                  <li>
                    <strong>Challenge (Win):</strong> If the player <em>had</em> a matching color
                    card (bluffed), <strong>they draw 4 cards</strong> instead and you keep your turn!
                  </li>
                  <li>
                    <strong>Challenge (Lose):</strong> If their +4 was legal (no matching color),{' '}
                    <strong>you draw 6 cards</strong> and lose your turn.
                  </li>
                </ul>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              4. How Cards Are Drawn &amp; Returned
            </h3>
            <p>
              All normal draws, +2/+4 penalties, and “Last Card!” catch penalties (+2) are taken from the
              top of the <strong>Draw Pile</strong>. If the Draw Pile runs out, the Discard Pile
              (except the top card) is automatically reshuffled into a new Draw Pile. In online
              matches, if a player leaves mid-game, their remaining cards are shuffled back into the
              Draw Pile and play continues without pausing.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              5. Calling “Last Card!” &amp; Catching
            </h3>
            <p>
              Press <strong>LAST CARD!</strong> when you are down to 1 card (or right before playing your
              second-to-last card). If another player taps <strong>Catch!</strong> before the next
              turn begins, you draw 2 penalty cards!
            </p>
          </div>

          <div>
            <h3 className="font-bold text-sm mb-1" style={{ color: theme.textPrimary }}>
              6. Scoring (500-Point Match)
            </h3>
            <p className="mb-1">
              When a player empties their hand, they win the round and score the sum of{' '}
              <strong>all opponents’ remaining cards</strong>:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              <li>
                <strong>Number cards (0–9):</strong> Face value (0–9 pts)
              </li>
              <li>
                <strong>Skip, Reverse, Draw Two (+2):</strong> 20 pts each
              </li>
              <li>
                <strong>Wild, Wild Draw Four (+4):</strong> 50 pts each
              </li>
            </ul>
            <p className="mt-1">
              Points accumulate across rounds—first player to reach the target score (default{' '}
              <strong>500 pts</strong>) wins the match!
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
