"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/forms/use-action-form";
import type { ActionResult } from "@/lib/actions/result";

/** Icon button that asks for confirmation, then runs a delete action. */
export function ConfirmDelete({
  title,
  description,
  action,
  label,
  onDeleted,
}: {
  title: string;
  description: React.ReactNode;
  action: () => Promise<ActionResult>;
  /** Accessible label for the icon button, e.g. "Delete Physics". */
  label: string;
  /** Called after a confirmed delete, e.g. to close a surrounding dialog. */
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction();

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label}>
          <Trash2 aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          {/* A plain button (not AlertDialogAction) so the dialog stays open until the delete is confirmed. */}
          <Button variant="destructive" disabled={pending} onClick={() =>
              run(action, () => {
                setOpen(false);
                onDeleted?.();
              })
            }>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
