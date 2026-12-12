import Link from "next/link";
import Image from "next/image";
import "./homepage.css";


function LogoMark({
  bubble = "#0369A1",
  line = "#FFFFFF",
}: {
  bubble?: string;
  line?: string;
}) {
  return (
    <svg
      className="mark"
      viewBox="0 0 64 64"
      role="img"
      aria-label="ClinicBot logo"
    >
      <rect x="2" y="3" width="60" height="46" rx="16" fill={bubble} />
      <path d="M14 44 L9 61 L31 46 Z" fill={bubble} />
      <polyline
        points="12,26 22,26 28,13 36,38 42,26 52,26"
        fill="none"
        stroke={line}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const metadata = {
  title: "ClinicBot – Pre-consultation patient intake",
  description:
    "Patients share symptoms before the visit. Doctors review an organized summary and can issue verifiable prescriptions.",
};

export default function HomePage() {
  return (
    <div className="home">
      <header>
        <div className="wrap">
          <nav aria-label="Main">
            <Link className="logo" href="/">
              <LogoMark /><span>Clinic<b>Bot</b></span>
            </Link>
            <div className="links">
              <a href="#about">About</a>
              <a href="#features">Features</a>
              <a href="#how">How it works</a>
              <a href="#prescriptions">Prescriptions</a>
              <a href="#security">Security</a>
              <a href="#contact">Contact</a>
            </div>
            <div className="grow"></div>
            <Link className="btn nav-auth" href="/login">Doctor login</Link>
            <Link className="btn solid nav-auth" href="/patient">Patient portal</Link>
            <Link className="btn menu" href="/patient">Patient portal</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="wrap">
            <div>
              <h1>Better conversations before the consultation starts.</h1>
              <p className="lead">
                ClinicBot helps patients share their symptoms and history before
                they see the doctor, then turns their answers into a clear
                summary the doctor can review and approve.
              </p>
              <div className="cta-row">
                <Link className="btn solid lg" href="/patient/register">Start as a patient</Link>
                <Link className="btn lg" href="/login">Doctor login</Link>
              </div>
              <p className="note">
                Summaries are drafts for doctors. ClinicBot never diagnoses or prescribes on its own:
                only a doctor can issue a prescription.
              </p>
            </div>

            <div className="mock" aria-label="Example of a clinical summary in ClinicBot">
              <div className="mock-float" aria-hidden="true"><b>&#10003;</b> AI drafts, doctor decides</div>
              <div className="mock-float two" aria-hidden="true"><b>&#10003;</b> QR-verified prescriptions</div>
              <div className="mock-top">
                <i></i><i></i><i></i>
                <span>Doctor dashboard · Session review</span>
              </div>
              <div className="mock-body">
                <div className="mock-head">
                  <b>Clinical summary</b>
                  <span className="badge">Pending review</span>
                </div>
                <p className="draft">AI-generated draft, requires doctor review</p>
                <div className="soap">
                  <div><b>Subjective</b>Joint pain for 2 days. No current medications. No known allergies.</div>
                  <div><b>Objective</b>No examination data provided yet.</div>
                  <div><b>Assessment</b>To be completed by the doctor.</div>
                  <div><b>Plan</b>Doctor reviews the information.</div>
                </div>
                <div className="mock-actions">
                  <span className="a">Approve summary</span>
                  <span className="b">Edit</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="stats">
          <div className="wrap">
            <div className="stats-grid">
              <div className="stat"><b>7</b><span>guided intake questions</span></div>
              <div className="stat"><b>SOAP</b><span>structured clinical summaries</span></div>
              <div className="stat"><b>Doctor</b><span>reviews every summary</span></div>
              <div className="stat"><b>QR</b><span>verifiable prescriptions</span></div>
            </div>
          </div>
        </div>

        <div className="trust">
          <div className="wrap">
            <Image className="tlogo" src="/logos/ptut.jpeg" alt="PTUT logo" width={56} height={56} />
            <Image className="tlogo" src="/logos/astc.jpeg" alt="ASTC logo" width={56} height={56} />
            <p className="trust-text"><b>Final Year Project</b> &middot; PTUT &middot; ASTC</p>
          </div>
        </div>

        <section id="about" style={{ paddingTop: 40 }}>
          <div className="wrap">
            <div className="center">
              <h2>Less paperwork at the front desk, more time with the patient</h2>
              <p>
                Patients often explain the same things at every visit, and doctors
                start with little context. ClinicBot collects the key details first
                and organizes them in a standard clinical format.
              </p>
            </div>
          </div>
        </section>

        <section id="features" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="feats">
              <article className="feat">
                <div className="ico">
                  <svg viewBox="0 0 24 24"><path d="M9 12h6M9 16h6M9 8h2" /><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /></svg>
                </div>
                <h3>Digital patient intake</h3>
                <p>Guided questions about symptoms, duration, medical history, medications and allergies.</p>
              </article>
              <article className="feat">
                <div className="ico">
                  <svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>
                </div>
                <h3>AI-assisted summaries</h3>
                <p>Answers become a SOAP-format draft. If AI is unavailable, a fallback keeps the workflow running.</p>
              </article>
              <article className="feat">
                <div className="ico">
                  <svg viewBox="0 0 24 24"><path d="M9 12l2 2 4-4" /><circle cx="12" cy="12" r="9" /></svg>
                </div>
                <h3>Doctor review and approval</h3>
                <p>Every summary stays Pending until a doctor reviews it, then marks it Reviewed or Approved.</p>
              </article>
              <article className="feat">
                <div className="ico">
                  <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
                </div>
                <h3>Search and filters</h3>
                <p>Find any patient session by name and filter by review status in seconds.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="band" id="how">
          <div className="wrap">
            <div className="center">
              <h2>How ClinicBot works</h2>
              <p>Three steps from the waiting room to a reviewed summary.</p>
            </div>
            <div className="flow">
              <div className="stepc"><div className="num">1</div><h3>Patient completes intake</h3><p>Scans a QR invitation or logs in and answers a few short questions.</p></div>
              <div className="stepc"><div className="num">2</div><h3>Information is organized</h3><p>ClinicBot prepares a structured summary and saves it to the session.</p></div>
              <div className="stepc"><div className="num">3</div><h3>Doctor reviews</h3><p>The doctor checks the draft, edits it if needed, approves it, and can then issue a prescription.</p></div>
            </div>
          </div>
        </section>

        <section>
          <div className="wrap split">
            <div>
              <h2>Invite patients with a QR code</h2>
              <p>
                Doctors can generate a QR code for a session straight from the
                dashboard. The patient scans it and goes directly to their intake form.
              </p>
              <ul className="checks">
                <li>Each code is tied to one session</li>
                <li>Codes expire after 30 minutes</li>
                <li>Download the code to print or share</li>
              </ul>
            </div>
            <div className="qr">
              <div className="qrbox" aria-hidden="true">
                <svg viewBox="0 0 21 21" shapeRendering="crispEdges">
                  <rect width="21" height="21" fill="#fff" />
                  <g fill="#0C3B5A"><path d="M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0z" /></g>
                  <g fill="#fff"><path d="M1 1h5v5H1zM15 1h5v5h-5zM1 15h5v5H1z" /></g>
                  <g fill="#0C3B5A">
                    <path d="M2 2h3v3H2zM16 2h3v3h-3zM2 16h3v3H2z" />
                    <path d="M8 0h2v2H8zM11 1h2v2h-2zM8 4h1v3H8zM10 5h2v2h-2zM9 8h3v1H9zM0 8h2v2H0zM3 9h3v2H3zM7 10h2v2H7zM11 9h2v3h-2zM14 8h2v2h-2zM18 8h3v2h-3zM15 11h3v2h-3zM19 12h2v2h-2zM8 13h3v2H8zM12 14h2v3h-2zM9 16h2v3H9zM15 15h2v2h-2zM18 16h3v2h-3zM13 18h3v3h-3zM18 19h2v2h-2zM8 19h1v2H8zM11 12h1v1h-1z" />
                  </g>
                </svg>
              </div>
              <div>
                <h3>Patient Intake QR Code</h3>
                <p>Session invitation, ready to scan.</p>
                <small>Expires in 30 minutes</small>
              </div>
            </div>
          </div>
        </section>

        <section id="prescriptions">
          <div className="wrap split">
            <div
              className="qr"
              style={{ background: "#fff", border: "1px solid var(--line)", color: "var(--ink)", display: "block" }}
            >
              <h3 style={{ color: "var(--navy)" }}>Check before you trust</h3>
              <p style={{ color: "var(--muted)" }}>
                A pharmacy scans the prescription QR code and sees the result at once.
              </p>
              <p style={{ marginTop: 18 }}>
                <span className="badge" style={{ background: "#D6ECFA", color: "#075985" }}>Valid</span>&nbsp;&nbsp;
                <span className="badge" style={{ background: "#FDE2E2", color: "#A61B1B" }}>Tampered</span>&nbsp;&nbsp;
                <span className="badge">Not found</span>
              </p>
            </div>
            <div>
              <h2>Safer prescriptions, verified by QR</h2>
              <p>
                After reviewing a summary, the doctor can issue a prescription.
                The patient keeps it in their portal and shows the QR code at the pharmacy.
              </p>
              <ul className="checks">
                <li>Medicines are checked against the patient’s recorded allergies and drug classes</li>
                <li>A doctor who proceeds despite a warning must acknowledge it, and the override is recorded</li>
                <li>Each prescription is digitally signed, so any later edit is detected</li>
                <li>The public verification page shows no patient name</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="band" id="security">
          <div className="wrap split">
            <div
              className="qr"
              style={{ background: "#fff", border: "1px solid var(--line)", color: "var(--ink)", display: "block" }}
            >
              <h3 style={{ color: "var(--navy)" }}>Doctors stay in control</h3>
              <p style={{ color: "var(--muted)" }}>
                ClinicBot prepares information. It never replaces the clinical decision.
              </p>
              <p style={{ marginTop: 18 }}>
                <span className="badge">Pending</span>&nbsp;→&nbsp;
                <span className="badge" style={{ background: "#DCE8FF", color: "#1D3FA8" }}>Reviewed</span>&nbsp;→&nbsp;
                <span className="badge" style={{ background: "#D6ECFA", color: "#075985" }}>Approved</span>
              </p>
            </div>
            <div>
              <h2>Built for privacy and safe use</h2>
              <ul className="checks">
                <li>Sign-in with secure token-based authentication</li>
                <li>Access limited to the signed-in patient and their assigned doctor</li>
                <li>AI output is always labelled as a draft that needs doctor review</li>
                <li>Prescriptions can only be issued by a doctor, after the summary is reviewed</li>
                <li>Secrets such as API keys are kept in environment variables, not in code</li>
              </ul>
            </div>
          </div>
        </section>

        <section>
          <div className="wrap">
            <div className="center">
              <h2>Get started</h2>
              <p>Choose how you use ClinicBot.</p>
            </div>
            <div className="who">
              <div className="card">
                <h3>I’m a patient</h3>
                <p style={{ color: "var(--muted)" }}>
                  Complete your intake before your visit so your doctor is prepared.
                </p>
                <div className="row">
                  <Link className="btn solid" href="/patient/register">Create account</Link>
                  <Link className="btn" href="/patient/login">Patient login</Link>
                </div>
              </div>
              <div className="card doc">
                <h3>I’m a doctor</h3>
                <p>Review patient intake sessions and AI-assisted summaries in one dashboard.</p>
                <div className="row">
                  <Link className="btn solid" href="/login">Doctor login</Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <section className="cta-band">
          <div className="wrap">
            <h2>Ready for a smarter pre-consultation?</h2>
            <p>Patients share their story first. Doctors review a clear summary and make the decision.</p>
            <div className="cta-row">
              <Link className="btn solid lg" href="/patient/register">Start as a patient</Link>
              <Link className="btn lg" href="/login">Doctor login</Link>
            </div>
          </div>
        </section>

      <footer id="contact">
        <div className="wrap">
          <div className="fg">
            <div>
              <Link className="logo" href="/"><LogoMark bubble="#7DD3FC" line="#0C3B5A" /><span>Clinic<b>Bot</b></span></Link>
              <p style={{ marginTop: 14, maxWidth: "34ch", fontSize: 15 }}>
                Pre-consultation patient intake and symptom summary portal.
              </p>
            </div>
            <div>
              <h4>Product</h4>
              <ul>
                <li><a href="#features">Features</a></li>
                <li><a href="#how">How it works</a></li>
                <li><a href="#prescriptions">Prescriptions</a></li>
                <li><a href="#security">Security</a></li>
              </ul>
            </div>
            <div>
              <h4>Access</h4>
              <ul>
                <li><Link href="/patient/login">Patient login</Link></li>
                <li><Link href="/patient/prescriptions">My prescriptions</Link></li>
                <li><Link href="/login">Doctor login</Link></li>
                <li><Link href="/patient/register">Patient sign up</Link></li>
              </ul>
            </div>
            <div>
              <h4>Contact</h4>
              <ul>
                <li><a href="mailto:contact@clinicbot.com">contact@clinicbot.com</a></li>
                <li><a href="https://github.com/Raheenfatima068/ClinicBot">GitHub</a></li>
              </ul>
            </div>
          </div>
          <div className="partners">
            <h4>Affiliated institutions</h4>
            <div className="plist">
              <div className="pcard">
                <div className="plogo">
                  <Image src="/logos/ptut.jpeg" alt="PTUT logo" width={64} height={64} />
                </div>
                <div>
                  <b>PTUT</b>
                  <span>Punjab Tianjin University of Technology</span>
                </div>
              </div>
              <div className="pcard">
                <div className="plogo">
                  <Image src="/logos/astc.jpeg" alt="ASTC logo" width={64} height={64} />
                </div>
                <div>
                  <b>ASTC</b>
                  <span>Academic Support and Training Centre</span>
                </div>
              </div>
            </div>
          </div>
          <p className="disc">
            ClinicBot supports clinical documentation. It is not a diagnosis or a
            substitute for medical advice, and it does not independently diagnose
            conditions or prescribe medication. Prescriptions are issued only by a
            licensed doctor, who remains responsible for every clinical decision.
            © 2026 ClinicBot.
          </p>
        </div>
      </footer>
    </div>
  );
}