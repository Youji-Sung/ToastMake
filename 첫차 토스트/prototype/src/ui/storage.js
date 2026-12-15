const key = 'toast.v1.';
export function read(k) {
  try {
    return JSON.parse(localStorage.getItem(key + k));
  } catch {
    return null;
  }
}
export function write(k, x, warn) {
  try {
    localStorage.setItem(key + k, JSON.stringify(x));
  } catch {
    warn();
  }
}
export function valid(x) {
  return (
    x?.version === 1 &&
    x.edition === '857a1c6' &&
    x.prefs &&
    x.run?.history instanceof Array &&
    ['intro', 'chapter', 'radio', 'prep', 'service', 'settle', 'choice', 'after', 'shop', 'end'].includes(
      x.scene,
    ) &&
    x.run?.slot &&
    x.session?.day <= 3 &&
    x.session?.carry &&
    x.session.results instanceof Array &&
    (x.scene != 'service' || x.session.state?.job)
  );
}
