export function deg2dms(deg, isLat) {
  const dir = isLat
            ? (deg >= 0 ? "N" : "S")
            : deg >= 0 ? "E" : "W";
  const abs = Math.abs(deg);
  let d = Math.floor(abs);
  const rawm = (abs - d) * 60;
  let m = Math.floor(rawm);
  let s = (rawm - m) * 60;
  s = Math.round((s + Number.EPSILON) * 1e+4) / 1e+4;  // 0.0001″ で丸め
  if (s >= 60) {
    s -= 60;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  if (m === 0 && s === 0) {
    return `${d}°${dir}`;
  }
  const mm = String(m).padStart(2, "0");
  if (s === 0) {
    return `${d}°${mm}'${dir}`;
  }
  let sFix = s.toFixed(4).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/, '');
  const parts = sFix.split('.');
  const secInt = parts[0].padStart(2, '0');
  const secFrac = parts[1] ? `.${parts[1]}` : '';
  return `${d}°${mm}'${secInt}${secFrac}"${dir}`;
}