import { SlowNote } from "@injurysub/ui";
import { BackBar, LineBar } from "../../../../../components/shell/loading-parts";
import { ManagerLoadingFrame } from "../../../../../components/shell/shell-frame";

// Shown while Confirm reads ESPN, and after about 3 seconds that the read can take up to 12
// (FM-CHOOSE-1), revealed by CSS alone.
export default function ConfirmLoading() {
  return (
    <ManagerLoadingFrame current="team" tabs={false}>
      <div className="page flow">
        <BackBar href="/app" label="Team" />
        <header className="titleblock">
          <LineBar className="t-title" bar="w-[70%]" />
          <LineBar className="titleblock-subtitle" bar="w-[45%]" />
        </header>
        <div className="sk h-[210px] w-full max-w-[374px]" aria-hidden="true" />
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
