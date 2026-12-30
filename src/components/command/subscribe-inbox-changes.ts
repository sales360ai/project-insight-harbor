import { supabase } from "@/integrations/supabase/client";

export function subscribeInboxChanges(topic: string, refresh: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 180);
  };
  const channel = supabase
    .channel(`${topic}:${crypto.randomUUID()}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "command_records",
      filter: "module=eq.inbox",
    }, schedule)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") schedule();
    });
  return () => {
    clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}
