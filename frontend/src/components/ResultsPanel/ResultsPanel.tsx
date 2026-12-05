import { motion } from "framer-motion";
import React, { useCallback, useEffect, useRef } from "react";
import type { HookData, UserData } from "../../types/hookData";
import "./ResultsPanel.css";

type ResultsPanelProps = {
  data: HookData;
  time: number;
  onClose: () => void;
  closing: boolean;
};

const TOTAL_TIME = 15;
const MAX_LINES = 18;

function getTotalLines(data: HookData) {
  return Math.min(Math.max(data.winners.length, data.losers.length, 1), MAX_LINES);
}

/**
 * `time` changes every animation frame. Only the derived values that actually change
 * (rows visible, message shown) are passed on, so the draggable panel re-renders a handful
 * of times instead of 60 times a second. framer-motion re-measures a draggable element on
 * every re-render by briefly removing its transform, which made the cursor flicker between
 * the panel and whatever is under it.
 */
export function ResultsPanel({data, time, onClose, closing}: ResultsPanelProps) {
  const totalLines = getTotalLines(data);
  const durationPerLine = TOTAL_TIME / totalLines;
  const localTime = Math.max(time - 10, 0);

  const rowsVisible = localTime >= TOTAL_TIME
    ? totalLines
    : Math.min(Math.floor(localTime / durationPerLine), totalLines);

  const showMessage = localTime >= TOTAL_TIME;

  // onClose is a new function on every parent render; keep the prop passed down stable.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const handleClose = useCallback(() => onCloseRef.current(), []);

  return (
    <ResultsPanelBody
      data={data}
      rowsVisible={rowsVisible}
      showMessage={showMessage}
      closing={closing}
      onClose={handleClose}
    />
  );
}

type ResultsPanelBodyProps = {
  data: HookData;
  rowsVisible: number;
  showMessage: boolean;
  closing: boolean;
  onClose: () => void;
};

const ResultsPanelBody = React.memo(function ResultsPanelBody(
  {data, rowsVisible, showMessage, closing, onClose}: ResultsPanelBodyProps
) {
  const winners: UserData[] = data.winners;
  const losers: UserData[] = data.losers;

  const totalLines = getTotalLines(data);
  const writeTime = (TOTAL_TIME / totalLines) * 0.8;

  const sortedLosers = [...losers].sort(
    (a, b) => (b?.bet_amount ?? 0) - (a?.bet_amount ?? 0)
  );

  const dragBoundsRef = useRef<HTMLDivElement>(null);
  const message = data.results_message;

  const sortedWinners = [...winners].sort(
    (a, b) => (b?.won_amount ?? 0) - (a?.won_amount ?? 0)
  );

  return (
    <>
    {/* Viewport-sized box that centres the panel and keeps it on screen while dragging. */}
    <div ref={dragBoundsRef} className="results-drag-bounds">
    {/* The outer element carries the drag offset and the inner one the slide in/out animation,
        so the two transforms don't overwrite each other. */}
    <motion.div
      drag
      dragConstraints={dragBoundsRef}
      dragMomentum={false}
      dragElastic={0}
      className="results-drag-wrapper"
    >
    <motion.div
      initial={{ x: 400 }}
      animate={{ x: closing ? window.innerWidth : 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="results-panel"
    >
      <div onClick={onClose} className="close-area">
        <div className="close-bg" />
        <div className="close-fold-shadow" />
        <div className="close-fold">
          <span className="close-x">✕</span>
        </div>
        <div className="close-line1" />
        <div className="close-line2" />
      </div>

      <div className="results-pages">
      <div className="page page-left">
        <div className="nb-row results-header">Lucky winners</div>

        <div className="nb-row grid-row subheader">
          <span style={{ transform: "rotate(-8deg)" }}>Name</span>
          <span style={{ justifySelf: "center", transform: "rotate(-4deg)" }}>
            Bet
          </span>
          <span style={{ justifySelf: "end" }}>Won</span>
        </div>

        {[...Array(totalLines)].map((_, i) => {
          if (i >= rowsVisible) return null;

          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -5 }}
              animate={{ opacity: 1, x: 0 }}
              className="nb-row grid-row"
            >
              <span style={{ justifySelf: "start" }}>
                <TypewriterText
                  text={sortedWinners[i]?.user_name ?? ""}
                />
              </span>

              <span style={{ justifySelf: "center" }}>
                <TypewriterText
                  text={sortedWinners[i]?.bet_amount ?? ""}
                  delay={Math.max(0, writeTime * 0.2)}
                />
              </span>

              <span style={{ justifySelf: "end" }}>
                <TypewriterText
                  text={sortedWinners[i]?.won_amount ?? ""}
                  delay={Math.max(0, writeTime * 0.4)}
                />
              </span>
            </motion.div>
          );
        })}
      </div>

      <div className="page page-right">
          <div className="nb-row results-header">Sore losers</div>

        <div className="nb-row grid-row subheader loser-header">
          <span style={{ transform: "rotate(3deg)", paddingTop: "8px" }}>Name</span>
          <span style={{ transform: "rotate(6deg)" }}>Lost</span>
        </div>

        {[...Array(sortedLosers.length)].map((_, i) => {
          if (i >= rowsVisible) return null;

          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -5 }}
              animate={{ opacity: 1, x: 0 }}
              className="nb-row loser-header"
            >
              <TypewriterText
                text={sortedLosers[i]?.user_name ?? ""}
                delay={writeTime * 0.5}
              />
              <TypewriterText
                text={sortedLosers[i]?.bet_amount ?? ""}
                delay={writeTime * 0.8}
              />
            </motion.div>
          );
        })}
      </div>
      </div>

      {/* Rendered (invisible) from the start so the centred panel doesn't jump when it fades in. */}
      {message && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: showMessage ? 1 : 0 }}
          transition={{ duration: 0.6 }}
          className="results-message"
          // Images are natively draggable; that would hijack dragging the panel.
          onDragStart={e => e.preventDefault()}
          // Written by the broadcaster through the database, so it is trusted HTML.
          dangerouslySetInnerHTML={{ __html: message }}
        />
      )}
    </motion.div>
    </motion.div>
    </div>
    </>
  );
});

const TypewriterText = React.memo(
  ({ text, delay = 0 }: { text: string | number; delay?: number }) => {
    return (
      <span>
        {text
          .toString()
          .split("")
          .map((char, i) => (
            <motion.span
              key={i}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: delay + i * 0.04,
                duration: 0.1,
              }}
              style={{ display: "inline-block" }}
            >
              {char}
            </motion.span>
          ))}
      </span>
    );
  }
);