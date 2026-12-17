export function eligiblePeer(pr, other) {
  return other.number !== pr.number && other.state === 'open' && !other.isDraft
    && other.baseBranch === pr.baseBranch;
}

export function sameRevision(pr, recorded) {
  return Boolean(pr?.headSha && pr.baseSha && pr.headSha === recorded?.headSha
    && pr.baseSha === recorded.baseSha);
}

// A direct merge simulation depends on two commits. Shared files also depend
// on the set of open peers, including those that shared no files at scan time.
export function currentForecast(pr, risk, pulls) {
  if (pr.isDraft || pr.state !== 'open' || !sameRevision(pr, risk)) return null;
  const peers = [...pulls.values()].filter(other => eligiblePeer(pr, other));
  const scanned = new Map(risk.scannedPeers?.map(peer => [peer.number, peer]));
  const complete = risk.baseBranch === pr.baseBranch && scanned.size === peers.length
    && peers.every(peer => sameRevision(peer, scanned.get(peer.number)));
  const overlaps = risk.overlaps.filter(item => {
    const other = pulls.get(item.number);
    return risk.baseBranch === pr.baseBranch && other && eligiblePeer(pr, other)
      && sameRevision(other, scanned.get(item.number)) && item.headSha === other.headSha;
  });
  return {
    ...risk, overlaps,
    coverage: complete && overlaps.length === risk.overlaps.length ? risk.coverage : 'partial',
  };
}
