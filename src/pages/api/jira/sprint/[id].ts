import { api, HttpError, query } from "@/server/api";
import { sprintIssues, withStatusTimes } from "@/server/jira";
import { decorate } from "@/server/tickets";

export default api({
  GET: async (req) => {
    const id = Number(query(req, "id"));
    if (!Number.isInteger(id)) throw new HttpError(400, "Invalid sprint id");
    const tickets = decorate(await sprintIssues(id));
    return query(req, "statusTimes") === "1" ? withStatusTimes(tickets) : tickets;
  },
});
