import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportingViewer } from "@/components/command/reporting-viewer";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), audit: vi.fn(), write: vi.fn(), permission: true }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/reporting-viewer.functions", () => ({ getReportingViewerTest: mocks.fetch }));
vi.mock("@/lib/admin.functions", () => ({ logSensitiveExport: mocks.audit }));
vi.mock("@/components/command/workspace", () => ({ useWorkspace: () => ({
  user: { id: "viewer-test" }, workspace: { permissions: mocks.permission ? [{ module: "reports", actions: ["export"] }] : [] },
}) }));
vi.mock("xlsx", () => ({ utils: { book_new: () => ({}), book_append_sheet: vi.fn(), json_to_sheet: (rows: unknown) => rows }, writeFile: mocks.write }));
const result = {
  environment: "Test", as_of: "2026-11-17T05:03:00Z", from: null, to: null,
  metrics: { enquiries: 0, unique_leads: null, qualified_enquiries: 2, open_opportunities: 3,
    overdue_open_tasks: 4, unscheduled_open_tasks: 5, pending_approvals: 6, completed_meetings: 7,
    approved_quotations: 8, meeting_to_quote_percent: 25.5, open_retention_reviews: 9,
    verified_paid_orders: 10, collected_inr: 123456.5 },
};
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}><ReportingViewer /></QueryClientProvider>);
}
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.permission = true; });
describe("Reporting Viewer loading, range and exports", () => {
  it("keeps loading distinct and disables export until the selected dates load", async () => {
    let resolve: (value: typeof result) => void = () => {};
    mocks.fetch.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    mount();
    expect(screen.getByRole("status")).toHaveTextContent("Loading Test summary");
    expect(screen.getByRole("button", { name: "Export Excel" })).toBeDisabled();
    resolve(result);
    await screen.findByText("Unavailable");
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export Excel" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Report from date"), { target: { value: "2026-11-01" } });
    expect(screen.getByRole("button", { name: "Export Excel" })).toBeDisabled();
    mocks.fetch.mockResolvedValueOnce({ ...result, from: "2026-11-01" });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenLastCalledWith({ data: { from: "2026-11-01", to: null } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Export Excel" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(mocks.write).toHaveBeenCalled());
    expect(mocks.audit).toHaveBeenCalledWith({ data: { module: "reports", ids: [], format: "Excel" } });
  });
  it("does not represent an RPC failure as zero", async () => {
    mocks.fetch.mockRejectedValueOnce(new Error("private database error"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Reporting summary unavailable");
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeDisabled();
  });
  it("requires the current export permission even with loaded aggregates", async () => {
    mocks.permission = false;
    mocks.fetch.mockResolvedValueOnce(result);
    mount();
    await screen.findByText("Unavailable");
    expect(screen.getByRole("button", { name: "Export Excel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeDisabled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});