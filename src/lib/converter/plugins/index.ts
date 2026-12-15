import type { ToolPlugin } from "../plugin";
import { genericList, toolState } from "./fallback";
import { gowitness, screenshots } from "./gowitness";
import {
  asnRanges,
  cdnMap,
  cnameProviders,
  hostIps,
  infraHostnames,
  ipExpansion,
  originCandidates,
  reverseDns,
} from "./infra";
import { certLogs, discoveries, dnsRecords, genericJsonl, infrastructure, phaseSummary, tlsDiscovered } from "./pipeline";
import { bruteHosts, passiveSubdomains, resolvedHosts } from "./subdomains";
import { virustotal } from "./virustotal";
import { httpx, liveUrlList, loginEndpoints, tlsRaw } from "./web";

/**
 * Registered tool plug-ins. First match wins, so specific plug-ins go first
 * and the catch-alls stay at the bottom. New tool? Write a plug-in, add it here.
 */
export const plugins: ToolPlugin[] = [
  // discovery
  bruteHosts,
  resolvedHosts,
  passiveSubdomains,
  virustotal,
  discoveries,
  certLogs,
  dnsRecords,
  phaseSummary,
  // infrastructure
  cdnMap,
  hostIps,
  originCandidates,
  cnameProviders,
  asnRanges,
  ipExpansion,
  reverseDns,
  tlsRaw,
  infraHostnames,
  infrastructure,
  tlsDiscovered,
  // web
  httpx,
  liveUrlList,
  loginEndpoints,
  gowitness,
  screenshots,
  // catch-alls
  toolState,
  genericJsonl,
  genericList,
];
