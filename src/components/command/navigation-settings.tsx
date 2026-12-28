import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, ArrowDown, GripVertical, Upload, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { navGroups } from "@/lib/command-model";
import {
  defaultNavigation,
  movePage,
  orderedPages,
  type NavigationLayout,
} from "@/lib/navigation-model";
import { saveNavigationLayout } from "@/lib/navigation.functions";
export function NavigationSettings({
  layout,
  userId,
  allowed,
  onClose,
}: {
  layout: NavigationLayout;
  userId: string;
  allowed: (key: string) => boolean;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(layout);
  const [drag, setDrag] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const client = useQueryClient();
  const save = useServerFn(saveNavigationLayout);
  const mutation = useMutation({
    mutationFn: () => save({ data: draft }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["personal-navigation", userId] });
      toast.success("Your personal layout is saved.");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 2 * 1024 * 1024
    ) {
      toast.error("Choose a PNG, JPEG or WebP image up to 2 MB.");
      return;
    }
    setUploading(true);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Image preview unavailable.");
      const scale = Math.min(128 / bitmap.width, 128 / bitmap.height);
      ctx.drawImage(
        bitmap,
        (128 - bitmap.width * scale) / 2,
        (128 - bitmap.height * scale) / 2,
        bitmap.width * scale,
        bitmap.height * scale,
      );
      bitmap.close();
      setDraft((d) => ({ ...d, logo: canvas.toDataURL("image/png") }));
    } catch {
      toast.error("This image could not be opened.");
    } finally {
      setUploading(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Customize your left panel</DialogTitle>
        <DialogDescription>
          Only you see these changes. Page permissions and destinations stay the same. Drag pages up
          or down within a section, or use the arrows.
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-4">
          {draft.logo ? (
            <img
              src={draft.logo}
              width={48}
              height={48}
              alt="Your account logo"
              className="size-12 rounded-lg object-contain"
            />
          ) : (
            <Upload size={24} className="text-primary" />
          )}
          <label className="min-w-0 flex-1 text-xs font-medium">
            Account logo{" "}
            <input
              aria-label="Account logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="mt-2 block w-full text-xs"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
            <span className="mt-1 block text-muted-foreground">
              PNG, JPEG or WebP · up to 2 MB · saved as a small personal thumbnail
            </span>
          </label>
          {draft.logo && (
            <Button variant="ghost" size="sm" onClick={() => setDraft({ ...draft, logo: "" })}>
              Remove logo
            </Button>
          )}
        </div>
        {navGroups.map(([group, items]) => {
          const visible = orderedPages(
            items.filter(([key]) => allowed(key)),
            draft.order,
          );
          return visible.length ? (
            <section key={group}>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{group}</h3>
              <div className="space-y-2">
                {visible.map(([key, label], index) => (
                  <div
                    key={key}
                    className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-2"
                    draggable
                    onDragStart={() => setDrag(key)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const order: string[] = visible.map(([k]) => k);
                      if (drag && order.includes(drag)) {
                        const from = order.indexOf(drag),
                          to = order.indexOf(key);
                        order.splice(from, 1);
                        order.splice(to, 0, drag);
                        setDraft({
                          ...draft,
                          order: [...draft.order.filter((k) => !order.includes(k)), ...order],
                        });
                      }
                      setDrag(null);
                    }}
                  >
                    <GripVertical size={16} className="cursor-grab text-muted-foreground" />
                    <input
                      aria-label={`Rename ${label}`}
                      className="form-input"
                      maxLength={48}
                      value={draft.labels[key] ?? label}
                      onChange={(e) =>
                        setDraft({ ...draft, labels: { ...draft.labels, [key]: e.target.value } })
                      }
                    />
                    <div className="flex">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Move ${label} up`}
                        disabled={index === 0}
                        onClick={() => {
                          const order = movePage(
                            visible.map(([k]) => k),
                            key,
                            -1,
                          );
                          setDraft({
                            ...draft,
                            order: [...draft.order.filter((k) => !order.includes(k)), ...order],
                          });
                        }}
                      >
                        <ArrowUp size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Move ${label} down`}
                        disabled={index === visible.length - 1}
                        onClick={() => {
                          const order = movePage(
                            visible.map(([k]) => k),
                            key,
                            1,
                          );
                          setDraft({
                            ...draft,
                            order: [...draft.order.filter((k) => !order.includes(k)), ...order],
                          });
                        }}
                      >
                        <ArrowDown size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null;
        })}
        <div className="sticky bottom-0 flex flex-wrap justify-between gap-2 border-t bg-card pt-4">
          <Button variant="outline" onClick={() => setDraft(defaultNavigation)}>
            <RotateCcw size={14} />
            Reset to default
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={
                mutation.isPending ||
                uploading ||
                Object.values(draft.labels).some((v) => !v.trim())
              }
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? "Saving…" : "Save my layout"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
