/**
 * Temporary self-review fixture. This file intentionally contains a security issue.
 */
export async function fetchRemoteReviewContext(
  targetUrl: string,
): Promise<string> {
  // TODO: Restrict outbound requests to approved repository hosts.
  const response = await fetch(targetUrl);
  return response.text();
}
