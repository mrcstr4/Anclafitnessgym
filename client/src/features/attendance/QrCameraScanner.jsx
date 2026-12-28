import { useCallback, useEffect, useId, useRef, useState } from "react";

export default function QrCameraScanner({ onScan }) {
  const scannerId = `attendance-scanner-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const scannerRef = useRef(null);
  const scanLocked = useRef(false);
  const [starting, setStarting] = useState(false);
  const [running, setRunning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");

  const stopCamera = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner) {
      try {
        if (scanner.isScanning) await scanner.stop();
        await scanner.clear();
      } catch (stopError) {
        console.error("Could not stop the attendance scanner cleanly.", stopError);
      }
    }
    setRunning(false);
  }, []);

  const handleScan = useCallback(async (decodedText) => {
    if (scanLocked.current) return;
    scanLocked.current = true;
    setProcessing(true);
    await stopCamera();
    try {
      await onScan(decodedText);
    } finally {
      scanLocked.current = false;
      setProcessing(false);
    }
  }, [onScan, stopCamera]);

  useEffect(() => () => {
    const scanner = scannerRef.current;
    if (scanner?.isScanning) {
      scanner.stop()
        .then(() => scanner.clear())
        .catch((stopError) => console.error("Could not stop the attendance scanner cleanly.", stopError));
    }
  }, []);

  async function startCamera() {
    if (starting || running || processing) return;
    setError("");
    setStarting(true);
    scanLocked.current = false;
    let scanner;

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      scanner = new Html5Qrcode(scannerId, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE]
      });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        handleScan,
        () => {}
      );
      setRunning(true);
    } catch (startError) {
      if (scanner && scannerRef.current === scanner) scannerRef.current = null;
      try {
        if (scanner?.isScanning) await scanner.stop();
        await scanner?.clear();
      } catch (cleanupError) {
        console.error("Could not clean up the attendance scanner.", cleanupError);
      }
      setError(startError.message || "Camera access could not be started.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="qr-scanner">
      <div id={scannerId} />
      {error && <p className="plans-error" role="alert">{error}</p>}
      {!running
        ? (
          <button className="button button-quiet" disabled={starting || processing} onClick={startCamera} type="button">
            {processing ? "Checking QR…" : starting ? "Starting camera…" : "Start camera"}
          </button>
        )
        : <button className="button button-quiet" onClick={stopCamera} type="button">Stop camera</button>}
      <p className="field-note">Camera access requires permission and a secure connection (HTTPS or localhost).</p>
    </div>
  );
}
