// Tell the sidebar's project list to refresh (after create / rename / delete).
const EVENT = "projects-changed";

export const notifyProjectsChanged = () => window.dispatchEvent(new Event(EVENT));

export function onProjectsChanged(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
