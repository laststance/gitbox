/**
 * Dialog Component
 *
 * A modal dialog component built on Radix UI Dialog primitive.
 * - Accessible modals with overlay and proper focus management
 * - Keyboard navigation support
 * - Subcomponents: DialogTrigger, DialogContent, DialogHeader, DialogTitle,
 *   DialogDescription, DialogFooter, DialogClose
 */

'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import * as React from 'react'

import { COARSE_HIT_TARGET_AFTER_CLASS } from '@/lib/constants/touch-target'
import { cn } from '@/lib/utils'

import { exceptOnToasts, ToastFocusBranch } from './toast-in-dialog'

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.memo(function DialogOverlay({
  className,
  ref,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay> & {
  ref?: React.Ref<React.ComponentRef<typeof DialogPrimitive.Overlay>>
}) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/80',
        className,
      )}
      {...props}
    />
  )
})

interface DialogContentProps extends React.ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  /**
   * Disables the close button in the corner. For a dialog that refuses to
   * close for a while (a request is running): a button that does nothing
   * when pressed should not look pressable.
   */
  isCloseDisabled?: boolean
}

const DialogContent = React.memo(function DialogContent({
  className,
  children,
  isCloseDisabled = false,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  ref,
  ...props
}: DialogContentProps & {
  ref?: React.Ref<React.ComponentRef<typeof DialogPrimitive.Content>>
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        // max-h + overflow-y-auto: on a short viewport (a phone on its side) the
        // dialog scrolls instead of being cut off above and below.
        // wrap-anywhere: a word that is longer than the dialog breaks. A board
        // name of 50 characters without a space made the dialog's one grid
        // column wider than a phone, and the dialog scrolled sideways.
        // bg-popover, the color of a menu: on bg-background a dialog was darker
        // than the cards it covers in the dark themes. --background follows, so
        // the fields and the gap of a focus ring inside have the same color.
        className={cn(
          'bg-popover data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto border p-6 wrap-anywhere shadow-lg duration-200 [--background:var(--popover)] sm:rounded-lg',
          className,
        )}
        {...props}
        // A toast above the dialog is not the page behind it
        onEscapeKeyDown={exceptOnToasts(onEscapeKeyDown)}
        onPointerDownOutside={exceptOnToasts(onPointerDownOutside)}
        onInteractOutside={exceptOnToasts(onInteractOutside)}
      >
        <ToastFocusBranch />
        {children}
        {/* A 32px target (44px for a finger) around the 16px cross, which
            stays where it was: 16px from the top and from the right */}
        <DialogPrimitive.Close
          // An onboarding closes the details with it
          data-dialog-close
          disabled={isCloseDisabled}
          className={`ring-offset-background focus:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-2 right-2 flex size-9 items-center justify-center rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-none disabled:pointer-events-none disabled:opacity-30 ${COARSE_HIT_TARGET_AFTER_CLASS}`}
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
})

const DialogHeader = React.memo(function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        // Left at every width: a title with an icon is a flex row and never
        // centered, so centered text under it looked misplaced on a phone
        'flex flex-col space-y-1.5 text-left',
        className,
      )}
      {...props}
    />
  )
})

const DialogFooter = React.memo(function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        // gap-2 also when the buttons are stacked (below 640px)
        'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  )
})

const DialogTitle = React.memo(function DialogTitle({
  className,
  ref,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title> & {
  ref?: React.Ref<React.ComponentRef<typeof DialogPrimitive.Title>>
}) {
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn(
        'text-lg leading-none font-semibold tracking-tight',
        className,
      )}
      {...props}
    />
  )
})

const DialogDescription = React.memo(function DialogDescription({
  className,
  ref,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description> & {
  ref?: React.Ref<React.ComponentRef<typeof DialogPrimitive.Description>>
}) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
})

export {
  Dialog,
  DialogPortal,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
