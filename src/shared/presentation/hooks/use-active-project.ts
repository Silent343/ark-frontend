"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { requestJson, RestError } from "@/shared/infrastructure/rest-client";

const STORAGE_KEY="ark.active-project";
const CHANGE_EVENT="ark:active-project-change";

/** Stores the workspace selection without coupling navigation to Project Management internals. */
export function selectActiveProject(projectId:string){
  if(typeof window==="undefined")return;
  window.localStorage.setItem(STORAGE_KEY,projectId);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT,{detail:projectId}));
}

export function clearActiveProject(projectId: string) {
  if (window.localStorage.getItem(STORAGE_KEY) !== projectId) return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener("storage", notify);
  };
}

/** Route and storage supply a candidate. Only an accessible project enables workspace navigation. */
export function useActiveProject(pathname: string) {
  const matched = pathname.match(/^\/projects\/([\w-]+)(?:\/|$)/)?.[1];
  const routeProject = matched && matched !== "new" ? matched : null;
  const storedProject = useSyncExternalStore(subscribe, () => window.localStorage.getItem(STORAGE_KEY), () => null);
  const projectId = routeProject ?? storedProject;
  const [validated, setValidated] = useState<{ id: string; pathname: string } | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let controller: AbortController | undefined;
    const validate = async () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const project = await requestJson<{ id: string }>(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
          signal: current.signal,
        });
        if (current.signal.aborted) return;
        if (project?.id !== projectId) {
          setValidated(null);
          return;
        }
        setValidated({ id: projectId, pathname });
        if (routeProject && window.localStorage.getItem(STORAGE_KEY) !== projectId)
          selectActiveProject(projectId);
      } catch (error) {
        if (current.signal.aborted) return;
        setValidated(null);
        if (error instanceof RestError && (error.status === 403 || error.status === 404))
          clearActiveProject(projectId);
      }
    };
    void validate();
    window.addEventListener("focus", validate);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", validate);
    };
  }, [pathname, projectId, routeProject]);

  return projectId && validated?.id === projectId && validated.pathname === pathname ? projectId : null;
}
