import { SlowNote } from "@injurysub/ui";
import { BackBar, LineBar } from "../../../../../components/shell/loading-parts";
import { ManagerLoadingFrame } from "../../../../../components/shell/shell-frame";

const ROWS = [0, 1, 2, 3];

// Shown while Choose or Confirm reads ESPN: option rows' placeholders, and after about 3 seconds
// that the read can take up to 12 (FM-CHOOSE-1), revealed by CSS alone.
export default function ChooseLoading() {
  return (
    <ManagerLoadingFrame current="team" tabs={false}>
      <div className="page single flow">
        <BackBar href="/app" label="Team" />
        <header className="choosehead">
          <div className="thumb sk" />
          <div>
            <LineBar className="t-title" bar="w-[80%]" />
            <LineBar className="mt-(--space-4) text-[13px]" bar="w-[55%]" />
          </div>
        </header>
        <section aria-busy="true">
          <div className="stack-8">
            {ROWS.map((row) => (
              <div key={row} className="orow" aria-hidden="true">
                <div className="orow-face" />
                <div className="orow-body">
                  <div className="sk h-[15px] w-[60%]" />
                  <div className="sk mt-(--space-6) h-[10px] w-[75%]" />
                  <div className="sk mt-(--space-12) h-[10px] w-[65%]" />
                </div>
              </div>
            ))}
          </div>
        </section>
        <p className="text-[13px] text-text-meta" role="status">
          Reading ESPN…
        </p>
        <div className="slow-later">
          <SlowNote>Still reading ESPN. Up to 12 seconds.</SlowNote>
        </div>
      </div>
    </ManagerLoadingFrame>
  );
}
