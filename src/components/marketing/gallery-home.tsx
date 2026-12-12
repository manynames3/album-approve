import Image from "next/image";
import Link from "next/link";
import { Instrument_Serif } from "next/font/google";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { PricingPlans } from "@/components/marketing/pricing-plans";
import { WorkflowPreview } from "@/components/marketing/workflow-preview";
import { ScrollcraftRuntime } from "@/components/marketing/scrollcraft-runtime";
import { RevisionComparison } from "@/components/marketing/revision-comparison";
import styles from "@/components/marketing/gallery-landing.module.css";

const display = Instrument_Serif({ subsets: ["latin"], weight: "400" });
const chapters = [
  ["Draft", "draft"],
  ["Feedback", "feedback"],
  ["Revision", "revision"],
  ["Approval", "approval"],
] as const;

export default function GalleryHome() {
  return (
    <ScrollcraftRuntime className={styles.root}>
      <Link href="#gallery" prefetch={false} className={styles.skip}>
        Skip to album story
      </Link>
      <header className={styles.header}>
        <Link
          href="/"
          className={styles.wordmark}
          aria-label="Album Approve home"
        >
          Album Approve
        </Link>
        <nav aria-label="Album story" className={styles.index}>
          {chapters.map(([label, id]) => (
            <Link key={id} href={`#${id}`} prefetch={false}>
              {label}
            </Link>
          ))}
        </nav>
        <div className={styles.headerActions}>
          <Link href="#access" prefetch={false}>
            Pricing
          </Link>
          <Link href="/sign-in" className={styles.login}>
            Log in
          </Link>
          <Link href="/sign-up" prefetch={false} className={styles.primary}>
            Use invite <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </header>
      <main id="gallery" tabIndex={-1}>
        <section id="draft" className={styles.hero} data-sc-act="flow">
          <div className={styles.heroCopy}>
            <p className={styles.audience}>Album proofing for photographers</p>
            <h1 className={display.className}>
              Print the album your client approved.
            </h1>
            <p className={styles.heroLead}>
              Share one link. Clients pin changes to each spread. Approval locks
              that version and records the date.
            </p>
            <div className={styles.heroActions}>
              <Link
                href="/proof/demo-proof-token"
                prefetch={false}
                className={styles.primary}
              >
                Try the client proof <ArrowRight size={16} aria-hidden />
              </Link>
              <Link
                prefetch={false}
                className={styles.textLink}
                href="#workflow"
              >
                Watch 24-second demo
              </Link>
            </div>
          </div>
          <div className={styles.albumShelf}>
            <div
              className={styles.backSpread}
              data-sc-parallax="-0.35"
              aria-hidden
            >
              <Image
                src="/demo/maya-liam/portraits.webp"
                alt=""
                width={1774}
                height={887}
                unoptimized
                loading="lazy"
              />
            </div>
            <figure className={styles.heroAlbum} data-sc-parallax="0.45">
              <div data-sc-tilt="2" className={styles.albumObject}>
                <Image
                  src="/demo/maya-liam/opening.webp"
                  alt="Maya and Liam's fictional wedding album, opening spread with photographs and wedding title"
                  width={1774}
                  height={887}
                  unoptimized
                  priority
                />
              </div>
              <figcaption>
                <span>Album draft</span>
                <span>Maya &amp; Liam / Four exported spreads</span>
              </figcaption>
            </figure>
          </div>
        </section>
        <section
          className={styles.introNote}
          aria-label="About the sample workflow"
        >
          <p>
            “The photo on the left” is hard to find in an email thread. Send one
            link so your client can point to the exact photo.
          </p>
          <p>
            Illustrative sequence. Fictional photographs and real app captures.
            Revisions are uploaded designs, not automatic edits.
          </p>
        </section>
        <section
          id="feedback"
          className={`${styles.chapter} ${styles.feedback}`}
          data-sc-act="flow"
        >
          <div className={styles.chapterHeading}>
            <h2 className={display.className}>
              See exactly where a change belongs.
            </h2>
            <p>
              Clients review the album through one link and pin a comment
              directly to the spread. No client account required.
            </p>
          </div>
          <figure className={styles.uiCapture} data-sc-in>
            <Image
              src="/product/gallery/feedback.webp"
              alt="Actual client proof with a pinned request to replace the ceremony spread with portraits"
              width={1440}
              height={1000}
              unoptimized
              loading="lazy"
            />
            <figcaption>
              <span>Client feedback</span>
              <span>Spread 2 / Comment saved</span>
            </figcaption>
          </figure>
          <blockquote className={styles.note}>
            <span className={styles.pin} aria-label="Comment 1">
              1
            </span>
            <p>&ldquo;Please use the portraits spread here.&rdquo;</p>
            <span>Fictional sample request</span>
          </blockquote>
          <figure className={styles.commentDetail}>
            <Image
              src="/product/gallery/comment-detail.webp"
              alt="Unaltered detail from the actual comment panel: Please use the portraits spread here"
              width={320}
              height={260}
              unoptimized
              loading="lazy"
            />
            <figcaption>Detail from the same client proof</figcaption>
          </figure>
        </section>
        <section
          id="revision"
          className={`${styles.chapter} ${styles.revision}`}
          data-sc-act="flow"
        >
          <div className={styles.chapterHeading}>
            <h2 className={display.className}>
              Replace the spread. Keep the feedback.
            </h2>
            <p>
              The studio replaces the requested spread with a new exported file.
              Its comments stay attached to the same spread.
            </p>
          </div>
          <RevisionComparison />
          <div className={styles.revisionCaption}>
            <span>Spread 2 / Ceremony to portraits</span>
            <span>Illustrative draft-to-replacement comparison</span>
          </div>
          <details className={styles.captureDetails}>
            <summary>
              See the replacement in the real studio workspace{" "}
              <ExternalLink size={16} aria-hidden />
            </summary>
            <Image
              src="/product/gallery/replacement.webp"
              alt="Actual studio workspace showing Replacement saved and the updated portraits image for spread 2"
              width={1440}
              height={1000}
              unoptimized
              loading="lazy"
            />
          </details>
          <p className={styles.smallCopy}>
            Design changes happen in your album software. Album Approve handles
            review, uploaded replacements, and comment resolution.
          </p>
        </section>
        <section
          id="approval"
          className={`${styles.chapter} ${styles.approval}`}
          data-sc-act="flow"
        >
          <div className={styles.chapterHeading}>
            <h2 className={display.className}>
              Lock the version your client approves.
            </h2>
            <p>
              Approval locks the spreads in place. Need a last-minute change?
              Start a new version without rewriting the original approval.
            </p>
          </div>
          <figure className={styles.uiCapture}>
            <Image
              src="/product/gallery/approval.webp"
              alt="Actual client proof after confirming approval of version 1, with the recorded approval message"
              width={1440}
              height={1000}
              unoptimized
              loading="lazy"
            />
            <figcaption>
              <span>
                <Check size={16} aria-hidden /> Client decision recorded
              </span>
              <span>Version 1 / Sample workflow</span>
            </figcaption>
          </figure>
          <div className={styles.decisionLinks}>
            <Link
              href="/proof/demo-proof-token"
              prefetch={false}
              className={styles.primary}
            >
              View demo proof <ArrowRight size={16} aria-hidden />
            </Link>
            <Link href="#workflow" prefetch={false} className={styles.textLink}>
              Watch the actual workflow <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </section>
        <section
          id="workflow"
          className={`${styles.chapter} ${styles.videoSection}`}
          data-sc-act="flow"
        >
          <div className={styles.chapterHeading}>
            <h2 className={display.className}>Watch the review happen.</h2>
            <p>
              A short desktop recording of uploading spreads, saving a pinned
              note, and confirming approval.
            </p>
          </div>
          <div className={styles.videoDetails}>
            <WorkflowPreview />
            <a
              href="/product/workflow-demo-desktop.mp4"
              className={styles.textLink}
            >
              Open the video directly <ExternalLink size={16} aria-hidden />
            </a>
          </div>
        </section>
        <section
          id="access"
          className={`${styles.chapter} ${styles.plans}`}
          data-sc-act="flow"
        >
          <div className={styles.chapterHeading}>
            <h2 className={display.className}>
              How many albums are in review?
            </h2>
            <p>
              Invited studios can review one active album for free. Compare
              planned monthly prices for larger workloads.
            </p>
          </div>
          <PricingPlans />
          <p className={styles.smallCopy}>
            Have a studio code? <Link href="/sign-up">Use your invitation</Link>
            . <Link href="/pricing">View plan details</Link>.
          </p>
        </section>
        <section
          id="trust"
          className={`${styles.chapter} ${styles.trust}`}
          data-sc-act="flow"
        >
          <h2 className={display.className}>Who can see your album?</h2>
          <div className={styles.trustCopy}>
            <p>
              Anyone with the link can open a proof unless you add a password.
              Set an expiration date or revoke the link when the review ends.
            </p>
            <p>
              The sample album is public. Use fictional files during the private
              beta and keep your original exports.
            </p>
          </div>
          <div className={styles.faq}>
            <details>
              <summary>Does this design albums or order prints?</summary>
              <p>
                No. It reviews exported designs, collects feedback, and records
                decisions. Design and print ordering stay in your existing
                tools.
              </p>
            </details>
            <details>
              <summary>Can I upload a PDF?</summary>
              <p>
                Export each spread as a JPG or PNG first. PDF placeholders
                cannot be approved.
              </p>
            </details>
            <details>
              <summary>Why not send a PDF by email?</summary>
              <p>
                You can. A proof link keeps notes next to the reviewed spread,
                allows replacements, and records the client&apos;s decision
                against an album version.
              </p>
            </details>
          </div>
        </section>
        <section className={styles.close} data-sc-act="flow">
          <h2 className={display.className}>
            Review an album as your client would.
          </h2>
          <Link
            href="/proof/demo-proof-token"
            prefetch={false}
            className={styles.primary}
          >
            View demo proof <ArrowRight size={16} aria-hidden />
          </Link>
          <p>
            No login needed. Already invited?{" "}
            <Link className={styles.textLink} href="/sign-up">
              Set up your studio
            </Link>
          </p>
        </section>
      </main>
      <footer className={styles.footer}>
        <span>Album Approve</span>
        <span>&copy;2026 SUPREME AI VENTURES LLC</span>
        <Link href="/sign-in">Studio login</Link>
      </footer>
    </ScrollcraftRuntime>
  );
}
