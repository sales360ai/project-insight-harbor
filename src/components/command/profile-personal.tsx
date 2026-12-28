import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Moon, Save, SlidersHorizontal, Sun, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getNavigationLayout, saveNavigationLayout } from "@/lib/navigation.functions";
import { defaultNavigation } from "@/lib/navigation-model";
import { squareImage } from "@/lib/image-resize";
import { useWorkspace } from "./workspace";

/** Personal look of the signed-in staff member: picture, title, theme and left panel. */
export function ProfilePersonal({
  userId,
  name,
  role,
}: {
  userId: string;
  name: string;
  role: string;
}) {
  const { dark, toggleTheme } = useWorkspace();
  const client = useQueryClient();
  const fetchLayout = useServerFn(getNavigationLayout);
  const save = useServerFn(saveNavigationLayout);
  const personal = useQuery({
    queryKey: ["personal-navigation", userId],
    queryFn: () => fetchLayout(),
    retry: false,
  });
  const layout = personal.data ?? defaultNavigation;
  const [photo, setPhoto] = useState("");
  const [title, setTitle] = useState("");
  useEffect(() => {
    setPhoto(layout.photo);
    setTitle(layout.title);
  }, [layout.photo, layout.title]);
  const mutation = useMutation({
    mutationFn: () => save({ data: { ...layout, photo, title: title.trim() } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["personal-navigation", userId] });
      toast.success("Your profile look is saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await squareImage(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "This image could not be opened.");
    }
  };
  const initials =
    name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("") || "KP";
  const changed = photo !== layout.photo || title.trim() !== layout.title;
  return (
    <div className="mb-10 grid max-w-4xl gap-5 lg:grid-cols-2">
      <section className="panel p-5" aria-label="Profile picture and title">
        <h2 className="text-sm font-semibold">Profile picture</h2>
        <p className="mt-1 text-xs text-muted-foreground">Shown only on your own account.</p>
        <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[image:var(--primary-grad)] text-xl font-bold text-primary-foreground">
            {photo ? (
              <img
                src={photo}
                alt="Your profile picture"
                width={80}
                height={80}
                className="size-20 object-cover"
              />
            ) : (
              initials
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{name || "Your name"}</div>
            <div className="mt-0.5 truncate text-xs text-muted-foreground">{title || role}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <label className="cursor-pointer">
                  <Camera />
                  {photo ? "Change picture" : "Upload picture"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    aria-label="Upload profile picture"
                    onChange={(e) => {
                      void pick(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              {photo && (
                <Button variant="ghost" size="sm" onClick={() => setPhoto("")}>
                  <Trash2 />
                  Remove
                </Button>
              )}
            </div>
          </div>
        </div>
        <label className="mt-5 block text-xs">
          Job title
          <input
            className="form-input mt-2"
            maxLength={60}
            placeholder="For example, Sales Head"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {personal.isError && (
          <p className="mt-3 text-xs text-destructive">Personal settings unavailable.</p>
        )}
        <Button
          className="mt-5"
          disabled={!changed || mutation.isPending || !personal.isSuccess}
          onClick={() => mutation.mutate()}
        >
          <Save />
          {mutation.isPending ? "Saving…" : "Save picture and title"}
        </Button>
      </section>
      <section className="panel p-5" aria-label="Appearance">
        <h2 className="text-sm font-semibold">Appearance</h2>
        <p className="mt-1 text-xs text-muted-foreground">Choose how the workspace looks for you.</p>
        <div className="mt-5 grid grid-cols-2 gap-2" role="group" aria-label="Theme">
          <Button
            variant={dark ? "outline" : "default"}
            aria-pressed={!dark}
            onClick={() => dark && toggleTheme()}
          >
            <Sun />
            Light
          </Button>
          <Button
            variant={dark ? "default" : "outline"}
            aria-pressed={dark}
            onClick={() => !dark && toggleTheme()}
          >
            <Moon />
            Dark
          </Button>
        </div>
        <div className="mt-5 border-t pt-5">
          <h3 className="text-xs font-semibold">Left panel</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Rename pages, change their order and add your account logo.
          </p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => window.dispatchEvent(new Event("cc-customize"))}
          >
            <SlidersHorizontal />
            Customize left panel
          </Button>
        </div>
      </section>
    </div>
  );
}
