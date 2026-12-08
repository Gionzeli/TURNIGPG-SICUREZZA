import { forwardDocumentAction } from "../forward-action.js";

export const runtime = "nodejs";

export async function POST(request) {
  return forwardDocumentAction(request, "compare-leave-balances");
}
