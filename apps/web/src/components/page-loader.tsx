import Image from "next/image";
import ratLogo from "../../rato branco enhanced.png";

type PageLoaderProps = {
  label?: string;
};

export function PageLoader({ label = "LOADING_INTERFACE" }: PageLoaderProps) {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="page-loader"
      role="status"
    >
      <div aria-hidden="true" className="page-loader__sweep" />

      <div className="page-loader__terminal">
        <div className="page-loader__status">
          <span>RMB_OS // BOOT</span>
          <span className="page-loader__online">
            <span className="page-loader__status-dot" />
            ONLINE
          </span>
        </div>

        <div className="page-loader__logo-shell">
          <div className="page-loader__logo-glitch" data-text="RATO">
            <Image
              alt=""
              className="page-loader__logo"
              fill
              priority
              sizes="112px"
              src={ratLogo}
            />
          </div>
        </div>

        <div className="page-loader__copy">
          <p className="page-loader__brand">RatoMusicBot</p>
          <p className="page-loader__label">
            &gt; {label}<span className="cursor-blink">_</span>
          </p>
        </div>

        <div className="page-loader__track">
          <span className="page-loader__progress" />
        </div>

        <div className="page-loader__meta">
          <span>SYNCING_MODULES</span>
          <span>PLEASE_WAIT</span>
        </div>
      </div>

      <span className="sr-only">Loading page</span>
    </main>
  );
}
