import { api, HttpError, query } from "@/server/api";
import { searchTickets, withStatusTimes } from "@/server/jira";
import { decorate } from "@/server/tickets";

export default api({
  GET: async (req) => {
    const jql = query(req, "jql").trim();
    if (!jql) throw new HttpError(400, "JQL is empty");
    const tickets = decorate(await searchTickets(jql, 200));
    return query(req, "statusTimes") === "1" ? withStatusTimes(tickets) : tickets;
  },
});
