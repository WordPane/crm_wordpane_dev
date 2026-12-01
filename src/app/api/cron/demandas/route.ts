import { remindOverdueMilestoneRequests } from "@/lib/queries/milestone-reminders";
import { processDemandDeadlines } from "@/lib/queries/demand-automation";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  }
  const [demands, overdueMilestoneRequests] = await Promise.all([processDemandDeadlines(), remindOverdueMilestoneRequests()]);
  return Response.json({ ...demands, overdueMilestoneRequests });
}
