import { useEffect, useRef, useState } from "react";
import "./RouletteTable.css";
import { numberColorMap, numbers, zero } from "./RouletteNumber";
import RouletteWheel from "./RouletteWheel";

type RouletteResult = {
  number: number;
  tags: string[];
};

const PREDICTION_POLL_MS = 15_000;

type RouletteTableProps = {
  setNotification: React.Dispatch<React.SetStateAction<string | null>>;
  /** Prediction whose results have been shown and dismissed. */
  finishedPredictionId: string | null;
};

export default function RouletteTable({ setNotification, finishedPredictionId }: RouletteTableProps) {
  const [result, setResult] = useState<RouletteResult | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [currentPrediction, setCurrentPrediction] = useState<{ id: string | null; final: boolean }>({ id: null, final: false });
  const wheelRef = useRef<{ spin: () => void }>(null);
  const lastPredictionIdRef = useRef<string | null>(null);

  // The page tends to stay open across many predictions, so keep checking which one is running.
  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const res = await fetch("/api/prediction/current");
        if (!res.ok) return;
        const data: { id: string | null; final: boolean } = await res.json();
        if (cancelled) return;

        // A new prediction is a new round: drop the previous spin's result so the status
        // text (e.g. the final-prediction reminder) isn't hidden behind "Landed on X".
        if (data.id !== null && data.id !== lastPredictionIdRef.current) {
          setResult(null);
          lastPredictionIdRef.current = data.id;
        }
        setCurrentPrediction({ id: data.id, final: data.final });
      } catch {
        // Keep the last known state; the next poll will retry.
      }
    };

    check();
    const id = window.setInterval(check, PREDICTION_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const showFinalNotice = currentPrediction.final && currentPrediction.id !== finishedPredictionId;

  const handleSpin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    wheelRef.current?.spin();
  };

  return (
    <section className="roulette-table">
      <div className="roulette-controls">
        <div className="roulette-controls__result" aria-live="polite">
          {result ? (
            <>
              Landed on{" "}
              <span className={`result-chip ${numberColorMap.get(result.number)}`}>
                {result.number}
              </span>
            </>
          ) : spinning ? (
            "No more bets"
          ) : showFinalNotice ? (
            <span className="final-notice">
              <span className="final-notice__label">Stock market close</span>
              Minimum bet 1000 points
            </span>
          ) : (
            "Place your bets"
          )}
        </div>
        <button
          type="button"
          className="spin-button"
          onClick={handleSpin}
          disabled={spinning}
        >
          {spinning ? "Spinning…" : "Spin"}
        </button>
      </div>

      <div className="roulette-board">
        <RouletteWheel
          onFinish={(res) => {
            setResult(res);
            setSpinning(false);
          }}
          setNotification={setNotification}
          ref={wheelRef}
        />

      <div className="table-shell">
        <div className="table-stack">
        <div className="table-underlay">
          <div className="underlay left" style={{ gridColumn: 1, gridRow: "1 / span 3" }}/>
          <div className="underlay center" style={{ gridColumn: "2 / span 12", gridRow: "1 / span 5" }}/>
          <div className="underlay right" style={{ gridColumn: 14, gridRow: "1 / span 3" }}/>
        </div>
        <div className="table-grid">
          <button
            type="button"
            className={`cell cell--zero tl bl cell--bet ${zero.color} ${
              result?.number === zero.value ? "winner" : ""
            }`}
            style={{ gridColumn: 1, gridRow: "1 / span 3" }}
          >
            {zero.value}
          </button>

          {numbers.map((number, index) => {
            const row = Math.floor(index / 12) + 1;
            const column = (index % 12) + 2;

            return (
              <button
                key={number.value}
                type="button"
                className={`cell cell--number ${number.color} ${
                  result?.number === number.value ? "winner" : ""
                }`}
                style={{ gridColumn: column, gridRow: row }}
              >
                {number.value}
              </button>
            );
          })}

          <button
            type="button"
            className="cell cell--bet tr green"
            style={{ gridColumn: 14, gridRow: 1 }}
          >
            2:1
          </button>
          <button
            type="button"
            className="cell cell--bet green"
            style={{ gridColumn: 14, gridRow: 2 }}
          >
            2:1
          </button>
          <button
            type="button"
            className="cell cell--bet br green"
            style={{ gridColumn: 14, gridRow: 3 }}
          >
            2:1
          </button>

          <button
            type="button"
            className={`cell cell--bet green ${result?.tags.includes("1st 12") ? "winner" : ""}`}
            style={{ gridColumn: "2 / span 4", gridRow: 4 }}
          >
            1st 12
          </button>
          <button
            type="button"
            className={`cell cell--bet green ${result?.tags.includes("2nd 12") ? "winner" : ""}`}
            style={{ gridColumn: "6 / span 4", gridRow: 4 }}
          >
            2nd 12
          </button>
          <button
            type="button"
            className={`cell cell--bet green ${result?.tags.includes("3rd 12") ? "winner" : ""}`}
            style={{ gridColumn: "10 / span 4", gridRow: 4 }}
          >
            3rd 12
          </button>

          <button
            type="button"
            className="cell bl cell--bet green"
            style={{ gridColumn: "2 / span 2", gridRow: 5 }}
          >
            Low
          </button>
          <button
            type="button"
            className="cell cell--bet green"
            style={{ gridColumn: "4 / span 2", gridRow: 5 }}
          >
            Even
          </button>
          <button
            type="button"
            className={`cell cell--bet red ${result?.tags.includes("red") ? "winner" : ""}`}
            style={{ gridColumn: "6 / span 2", gridRow: 5 }}
          >
            Red
          </button>
          <button
            type="button"
            className={`cell cell--bet black ${result?.tags.includes("black") ? "winner" : ""}`}
            style={{ gridColumn: "8 / span 2", gridRow: 5 }}
          >
            Black
          </button>
          <button
            type="button"
            className="cell cell--bet green"
            style={{ gridColumn: "10 / span 2", gridRow: 5 }}
          >
            Odd
          </button>
          <button
            type="button"
            className="cell br cell--bet green"
            style={{ gridColumn: "12 / span 2", gridRow: 5 }}
          >
            High
          </button>
        </div>
      </div>
      </div>
      </div>
    </section>
  );
}
