import { LoadingRows, SlowNote } from "@injurysub/ui";
import { LineBar } from "../../../components/shell/loading-parts";
import { ManagerLoadingFrame } from "../../../components/shell/shell-frame";

const STARTER_SLOTS = ["PG", "SG", "G", "SF", "PF", "F", "C", "C", "UTIL", "UTIL"];

// Shown while the team page reads ESPN through the worker: placeholders the size of the real
// panels, so nothing shifts when the data lands, and after about 3 seconds that the read can take
// up to 12 (FM-BOARD-8), revealed by CSS alone.
export default function TeamPageLoading() {
  return (
    <ManagerLoadingFrame current="team">
      <div className="page">
        <header className="team-head">
          <div className="min-w-0 grow">
            <LineBar className="t-title" bar="w-[60%]" />
            <LineBar className="answer" bar="w-[40%]" />
          </div>
        </header>
        <div className="team-cols" aria-busy="true">
          <div className="team-roster">
            <div className="fresh min-h-(--size-target)">
              <p role="status">Reading ESPN…</p>
            </div>
            <div className="slow-later">
              <SlowNote>Still reading ESPN. Up to 12 seconds.</SlowNote>
            </div>
            <LoadingRows slots={STARTER_SLOTS} />
          </div>
        </div>
      </div>
    </ManagerLoadingFrame>
  );
}
