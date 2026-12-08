"use client";

import * as React from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { clientFetch } from "@/lib/api.client";
import { formatNaira } from "@/lib/utils";
import type { PricingTier, TicketProduct, VisitorCategory } from "@/types/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

/** TanStack Query key for the ticket products list (design Section 11). */
const TICKET_PRODUCTS_KEY = ["ticket-products"] as const;

// ---------------------------------------------------------------------------
// Validation schemas (react-hook-form + zod)
// ---------------------------------------------------------------------------

const createProductSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  description: z.string().max(500, "Description is too long").optional(),
});
type CreateProductValues = z.infer<typeof createProductSchema>;

/** Height-based visitor categories, in the order the public site lists them. */
const CATEGORIES: { value: VisitorCategory; label: string }[] = [
  { value: "STANDARD", label: "Standard (over 150 cm)" },
  { value: "JUNIOR", label: "Junior (90–150 cm)" },
  { value: "TODDLER", label: "Toddler (under 90 cm)" },
];

const categoryName = (category: string) =>
  category.charAt(0) + category.slice(1).toLowerCase();

/** Optional naira amount typed into a number input; "" means none. */
const optionalPrice = z
  .string()
  .trim()
  .refine((v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0), "Enter an amount in naira, or leave empty");

const pricingTierSchema = z
  .object({
    category: z.enum(["STANDARD", "JUNIOR", "TODDLER"]),
    price: z.coerce
      .number({ invalid_type_error: "Price must be a number" })
      .int("Price must be a whole number")
      .min(0, "Price cannot be negative"),
    valid_from: z.string().min(1, "Start date is required"),
    valid_to: z.string().optional(),
    promo_price: optionalPrice,
    promo_valid_from: z.string().optional(),
    promo_valid_to: z.string().optional(),
  })
  .refine((v) => !v.valid_to || v.valid_to >= v.valid_from, {
    path: ["valid_to"],
    message: "Must be on or after the start date",
  })
  .refine((v) => v.promo_price === "" || (v.promo_valid_from && v.promo_valid_to), {
    path: ["promo_valid_from"],
    message: "A promo price needs a start and end date",
  })
  .refine((v) => !v.promo_valid_from || !v.promo_valid_to || v.promo_valid_to >= v.promo_valid_from, {
    path: ["promo_valid_to"],
    message: "Must be on or after the promo start date",
  });
type PricingTierValues = z.infer<typeof pricingTierSchema>;

const EMPTY_TIER: PricingTierValues = {
  category: "STANDARD",
  price: 0,
  valid_from: "",
  valid_to: "",
  promo_price: "",
  promo_valid_from: "",
  promo_valid_to: "",
};

function tierToValues(tier: PricingTier): PricingTierValues {
  return {
    category: tier.category,
    price: tier.price,
    valid_from: tier.valid_from,
    valid_to: tier.valid_to ?? "",
    promo_price: tier.promo_price === null ? "" : String(tier.promo_price),
    promo_valid_from: tier.promo_valid_from ?? "",
    promo_valid_to: tier.promo_valid_to ?? "",
  };
}

const orNull = (v?: string) => (v?.trim() ? v.trim() : null);

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export function TicketProductsManager({
  initialProducts,
}: {
  initialProducts: TicketProduct[];
}) {
  // Seed the client cache with the SSR data so the list is populated on first
  // paint and stays in sync with mutation invalidations.
  const { data: products = initialProducts } = useQuery({
    queryKey: TICKET_PRODUCTS_KEY,
    queryFn: () => clientFetch<TicketProduct[]>("/api/ticket-products"),
    initialData: initialProducts,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <CreateProductDialog />
      </div>

      {products.length === 0 ? (
        <p className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
          No ticket products yet. Create one to get started.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProductCard({ product }: { product: TicketProduct }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="truncate">{product.name}</CardTitle>
          {product.description ? (
            <CardDescription className="line-clamp-2">
              {product.description}
            </CardDescription>
          ) : null}
        </div>
        <Badge variant={product.active ? "default" : "secondary"}>
          {product.active ? "Active" : "Inactive"}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Pricing tiers
          </span>
          {product.pricing_tiers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pricing tiers yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {product.pricing_tiers.map((tier) => (
                <PricingTierRow key={tier.id} productId={product.id} tier={tier} />
              ))}
            </ul>
          )}
        </div>
        <AddPricingTierDialog productId={product.id} />
      </CardContent>
    </Card>
  );
}

function PricingTierRow({ productId, tier }: { productId: string; tier: PricingTier }) {
  const [editing, setEditing] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const queryClient = useQueryClient();

  const remove = useMutation({
    mutationFn: () =>
      clientFetch(`/api/ticket-products/${productId}/pricing-tiers/${tier.id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TICKET_PRODUCTS_KEY });
      toast.success(`${categoryName(tier.category)} price removed.`);
      setRemoving(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const today = new Date().toISOString().slice(0, 10);
  const promoOn =
    tier.promo_price !== null &&
    tier.promo_valid_from !== null &&
    tier.promo_valid_to !== null &&
    tier.promo_valid_to >= today;

  return (
    <li className="flex items-center gap-2 rounded-md bg-muted/40 py-1 pl-3 pr-1 text-sm">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{categoryName(tier.category)}</span>
        <span className="text-xs text-muted-foreground">
          {tier.valid_from} → {tier.valid_to ?? "open-ended"}
          {promoOn ? ` · promo ${formatNaira(tier.promo_price!)} ${tier.promo_valid_from}–${tier.promo_valid_to}` : ""}
        </span>
      </div>
      <span>{formatNaira(tier.price)}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 min-h-8"
        aria-label={`Edit ${categoryName(tier.category)} price`}
        onClick={() => setEditing(true)}
      >
        <Pencil className="size-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 min-h-8"
        aria-label={`Remove ${categoryName(tier.category)} price`}
        onClick={() => setRemoving(true)}
      >
        <Trash2 className="size-3.5" />
      </Button>

      <EditPricingTierDialog productId={productId} tier={tier} open={editing} onOpenChange={setEditing} />

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the {categoryName(tier.category)} price?</AlertDialogTitle>
            <AlertDialogDescription>
              {formatNaira(tier.price)} from {tier.valid_from} to {tier.valid_to ?? "open-ended"}. Guests can&apos;t
              book this category on dates no other {categoryName(tier.category).toLowerCase()} price covers. Bookings
              already made keep their price.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                remove.mutate();
              }}
              disabled={remove.isPending}
            >
              {remove.isPending ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Create product dialog — POST /api/ticket-products
// ---------------------------------------------------------------------------

function CreateProductDialog() {
  const [open, setOpen] = React.useState(false);
  const queryClient = useQueryClient();

  const form = useForm<CreateProductValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: { name: "", description: "" },
  });

  const mutation = useMutation({
    mutationFn: (values: CreateProductValues) =>
      clientFetch<TicketProduct>("/api/ticket-products", {
        method: "POST",
        body: JSON.stringify({
          name: values.name,
          description: values.description?.trim() ? values.description : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TICKET_PRODUCTS_KEY });
      toast.success("Ticket product created.");
      form.reset();
      setOpen(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>Create ticket product</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create ticket product</DialogTitle>
          <DialogDescription>
            Add a new ticket product. You can add pricing tiers afterwards.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            className="flex flex-col gap-4"
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="Day Pass" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional description"
                      rows={3}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Creating…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Pricing tier fields, shared by the add and edit dialogs
// ---------------------------------------------------------------------------

function PricingTierFields({ form }: { form: UseFormReturn<PricingTierValues> }) {
  return (
    <>
      <FormField
        control={form.control}
        name="category"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Category</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger>
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="price"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Price (₦)</FormLabel>
            <FormControl>
              <Input type="number" min={0} step={1} placeholder="0" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="valid_from"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Valid from</FormLabel>
              <FormControl>
                <Input type="date" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="valid_to"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Valid to (optional)</FormLabel>
              <FormControl>
                <Input type="date" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
      <fieldset className="flex flex-col gap-4 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">Promo price (optional)</legend>
        <FormField
          control={form.control}
          name="promo_price"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Promo price (₦)</FormLabel>
              <FormControl>
                <Input type="number" min={0} step={1} placeholder="Leave empty for none" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="promo_valid_from"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Promo from</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="promo_valid_to"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Promo to</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      </fieldset>
    </>
  );
}

// ---------------------------------------------------------------------------
// Add pricing tier dialog — POST /api/ticket-products/:id/pricing-tiers
// ---------------------------------------------------------------------------

function AddPricingTierDialog({ productId }: { productId: string }) {
  const [open, setOpen] = React.useState(false);
  const queryClient = useQueryClient();

  const form = useForm<PricingTierValues>({
    resolver: zodResolver(pricingTierSchema),
    defaultValues: EMPTY_TIER,
  });

  const mutation = useMutation({
    mutationFn: (values: PricingTierValues) => {
      const promo = orNull(values.promo_price);
      return clientFetch<PricingTier>(`/api/ticket-products/${productId}/pricing-tiers`, {
        method: "POST",
        body: JSON.stringify({
          category: values.category,
          price: values.price,
          valid_from: values.valid_from,
          valid_to: orNull(values.valid_to),
          ...(promo !== null
            ? {
                promoPrice: Number(promo),
                promoValidFrom: values.promo_valid_from,
                promoValidTo: values.promo_valid_to,
              }
            : {}),
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TICKET_PRODUCTS_KEY });
      toast.success("Pricing tier added.");
      form.reset(EMPTY_TIER);
      setOpen(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset(EMPTY_TIER);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Add pricing tier
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add pricing tier</DialogTitle>
          <DialogDescription>
            Set the price for a visitor category and its validity window. To change a price from a date, add a
            tier starting that day; the latest start date wins.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form className="flex flex-col gap-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <PricingTierFields form={form} />
            <DialogFooter>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Adding…" : "Add tier"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Edit pricing tier dialog — PATCH /api/ticket-products/:id/pricing-tiers/:tierId
// ---------------------------------------------------------------------------

function EditPricingTierDialog({
  productId,
  tier,
  open,
  onOpenChange,
}: {
  productId: string;
  tier: PricingTier;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();

  const form = useForm<PricingTierValues>({
    resolver: zodResolver(pricingTierSchema),
    defaultValues: tierToValues(tier),
  });

  // Start from the saved tier each time the dialog opens.
  React.useEffect(() => {
    if (open) form.reset(tierToValues(tier));
  }, [open, tier, form]);

  const mutation = useMutation({
    mutationFn: (values: PricingTierValues) => {
      // Send only what changed, so an untouched start date that the API fills
      // in from the product stays tied to the product.
      const before = tierToValues(tier);
      const body: Record<string, unknown> = {};
      if (values.category !== before.category) body.category = values.category;
      if (values.price !== before.price) body.price = values.price;
      if (values.valid_from !== before.valid_from) body.valid_from = values.valid_from;
      if ((values.valid_to ?? "") !== before.valid_to) body.valid_to = orNull(values.valid_to);
      if (values.promo_price !== before.promo_price) {
        const promo = orNull(values.promo_price);
        body.promo_price = promo === null ? null : Number(promo);
      }
      if ((values.promo_valid_from ?? "") !== before.promo_valid_from) {
        body.promo_valid_from = orNull(values.promo_valid_from);
      }
      if ((values.promo_valid_to ?? "") !== before.promo_valid_to) {
        body.promo_valid_to = orNull(values.promo_valid_to);
      }
      if (Object.keys(body).length === 0) return Promise.resolve(null);
      return clientFetch<PricingTier>(`/api/ticket-products/${productId}/pricing-tiers/${tier.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    onSuccess: (saved) => {
      if (saved) {
        queryClient.invalidateQueries({ queryKey: TICKET_PRODUCTS_KEY });
        toast.success(`${categoryName(saved.category)} price saved.`);
      }
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit {categoryName(tier.category)} price</DialogTitle>
          <DialogDescription>
            Changes apply to new bookings straight away; bookings already made keep their price.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form className="flex flex-col gap-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <PricingTierFields form={form} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
