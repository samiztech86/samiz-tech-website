"use client";

import {
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";

type Props = {
  token: string;
  projectReference: string;
  requiresEmail: boolean;
};

export default function HandoverForm({
  token,
  projectReference,
  requiresEmail,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [observations, setObservations] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  function getCanvasPoint(
    event: PointerEvent<HTMLCanvasElement>,
  ) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();

    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function startDrawing(event: PointerEvent<HTMLCanvasElement>) {
    if (loading || success) return;

    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) return;

    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);

    const point = getCanvasPoint(event);

    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#0f172a";

    drawingRef.current = true;
  }

  function continueDrawing(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;

    event.preventDefault();

    const context = event.currentTarget.getContext("2d");
    if (!context) return;

    const point = getCanvasPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();

    setHasSignature(true);
  }

  function stopDrawing() {
    drawingRef.current = false;
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    context?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!accepted) {
      setError("Please confirm acceptance before signing.");
      return;
    }

    if (!hasSignature || !canvasRef.current) {
      setError("Please provide your signature.");
      return;
    }

    if (signerName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }

    if (requiresEmail && !signerEmail.trim()) {
      setError("Enter the email address associated with this invitation.");
      return;
    }

    setLoading(true);

    try {
      const signatureDataUrl =
        canvasRef.current.toDataURL("image/png");

      const response = await fetch(
        `/api/operations/handover/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            signer_name: signerName.trim(),
            signer_email: signerEmail.trim() || null,
            acceptance_confirmed: accepted,
            signature_data_url: signatureDataUrl,
            client_observations: observations.trim() || null,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        setError(
          result.error ||
            "We could not submit your acceptance. Please try again.",
        );
        return;
      }

      setSuccess(true);
    } catch {
      setError(
        "A connection error occurred. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div
        role="status"
        className="mt-6 rounded-xl border border-green-200 bg-green-50 p-5"
      >
        <h3 className="font-bold text-green-900">
          Handover acceptance submitted
        </h3>
        <p className="mt-2 text-sm leading-6 text-green-800">
          Your electronic acceptance for project {projectReference} has
          been recorded. Please retain this project reference for your
          records.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-6">
      <label className="block text-sm font-semibold">
        Full name of person signing
        <input
          required
          minLength={2}
          maxLength={150}
          autoComplete="name"
          value={signerName}
          onChange={(event) => setSignerName(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-blue-600"
          placeholder="Enter your full name"
        />
      </label>

      <label className="block text-sm font-semibold">
        Email address {requiresEmail ? "(required)" : "(optional)"}
        <input
          type="email"
          required={requiresEmail}
          maxLength={254}
          autoComplete="email"
          value={signerEmail}
          onChange={(event) => setSignerEmail(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-blue-600"
          placeholder="Enter your email address"
        />
      </label>

      <div>
        <div className="flex items-center justify-between gap-3">
          <label className="text-sm font-semibold">
            Electronic signature
          </label>
          <button
            type="button"
            onClick={clearSignature}
            disabled={loading}
            className="text-sm font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50"
          >
            Clear signature
          </button>
        </div>

        <div className="mt-2 overflow-hidden rounded-xl border border-slate-300 bg-white">
          <canvas
            ref={canvasRef}
            width={900}
            height={260}
            aria-label="Draw your electronic signature in this area"
            className="block h-48 w-full touch-none"
            onPointerDown={startDrawing}
            onPointerMove={continueDrawing}
            onPointerUp={stopDrawing}
            onPointerCancel={stopDrawing}
            onLostPointerCapture={stopDrawing}
          />
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Sign using your finger, stylus or mouse.
        </p>
      </div>

      <label className="block text-sm font-semibold">
        Observations, defects or outstanding concerns
        <textarea
          rows={4}
          maxLength={5000}
          value={observations}
          onChange={(event) => setObservations(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-blue-600"
          placeholder="Describe any outstanding concerns, or leave blank if there are none."
        />
      </label>

      <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm leading-6">
        <input
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          className="mt-1 h-4 w-4 shrink-0"
        />
        <span>
          I confirm that I am authorised to sign on behalf of the client,
          have reviewed the project handover information, and acknowledge
          the acceptance of the completed work subject to any observations
          recorded above.
        </span>
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !accepted || !hasSignature}
        className="w-full rounded-xl bg-blue-700 px-6 py-4 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? "Submitting acceptance..." : "Sign and submit handover"}
      </button>

      <p className="text-xs leading-5 text-slate-500">
        Submitting this form records your name, signature, acceptance
        confirmation and any observations against this project.
      </p>
    </form>
  );
}