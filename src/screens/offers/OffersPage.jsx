import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/FormError";
import { TextField } from "@/components/Field";
import { Label } from "@/components/ui/label";
import { LoadState } from "@/components/LoadState";
import { offersApi } from "@/api/seller.api";
import { errorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/dates";

const KEY = ["offers"];

export const OFFER_STATUS = {
  draft: ["Draft", "muted"],
  pending_review: ["In review", "warn"],
  approved: ["Live", "ok"],
  paused: ["Paused", "info"],
  rejected: ["Changes needed", "danger"],
};

/** The offer form's rules — the server's (couponOffer.service.js offerFields). */
export function validateOffer(f) {
  const e = {};
  const title = f.title.trim();
  if (title.length < 3) e.title = "Give the offer a short title";
  else if (title.length > 120) e.title = "At most 120 characters";
  if (f.terms.trim().length > 2000) e.terms = "At most 2,000 characters";
  const age = (v) => (String(v ?? "").trim() === "" ? null : Number(v));
  const min = age(f.ageMin);
  const max = age(f.ageMax);
  const bad = (n) => n !== null && (!Number.isInteger(n) || n < 10 || n > 100);
  if (bad(min)) e.ageMin = "A whole number from 10 to 100";
  if (bad(max)) e.ageMax = "A whole number from 10 to 100";
  if (!e.ageMin && !e.ageMax && min !== null && max !== null && min > max)
    e.ageMax = "Must be at least the minimum age";
  return e;
}

// Who an offer is for (couponOffer.service.js: targetGender, ageMin, ageMax). Customers only get
// offers they match; one whose gender or age isn't known only gets offers open to everyone.
export const AUDIENCES = [
  { value: "all", label: "Everyone" },
  { value: "female", label: "Women" },
  { value: "male", label: "Men" },
];

/** "Women · 18–35", "Everyone · any age", "Men · 25+", "Everyone · up to 40". */
export function audienceLabel(o) {
  const who =
    AUDIENCES.find((a) => a.value === (o.targetGender ?? "all"))?.label ??
    "Everyone";
  const { ageMin: min, ageMax: max } = o;
  const ages =
    min != null && max != null
      ? `${min}–${max}`
      : min != null
        ? `${min}+`
        : max != null
          ? `up to ${max}`
          : "any age";
  return `${who} · ${ages}`;
}

// Every coupon is valid for a fixed 30 days (set by Yulo), so an offer has no validity of its own.
export const COUPON_VALIDITY_DAYS = 30;

const ageOrNull = (v) => (String(v ?? "").trim() === "" ? null : Number(v));

export const offerBody = (f) => ({
  title: f.title.trim(),
  terms: f.terms.trim(),
  targetGender: f.targetGender ?? "all",
  ageMin: ageOrNull(f.ageMin),
  ageMax: ageOrNull(f.ageMax),
});

/**
 * Offers: what a coupon gives the customer. Written here, approved by Yulo before customers
 * receive it. Editing a live or paused offer sends it back to review.
 */
export default function OffersPage() {
  const queryClient = useQueryClient();
  const offers = useQuery({ queryKey: KEY, queryFn: offersApi.list });
  const [editing, setEditing] = useState(null); // null | 'new' | offer

  const replace = (offer) =>
    queryClient.setQueryData(KEY, (list = []) =>
      list.some((o) => o._id === offer._id)
        ? list.map((o) => (o._id === offer._id ? offer : o))
        : [offer, ...list],
    );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-brand-dark">Offers</h1>
        {editing === null ? (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" /> New offer
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Customers get your live offer as a coupon after ordering food on Yulo.
        Every new or changed offer is checked by Yulo before customers see it.
      </p>

      {editing !== null ? (
        <OfferForm
          offer={editing === "new" ? null : editing}
          onSaved={(offer) => {
            replace(offer);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      <LoadState query={offers} errorText="Could not load your offers.">
        {(list) =>
          list.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No offers yet. Create one to start reaching customers.
            </p>
          ) : (
            <ul className="space-y-3">
              {list.map((o) => (
                <OfferCard
                  key={o._id}
                  offer={o}
                  onEdit={() => setEditing(o)}
                  onChanged={replace}
                />
              ))}
            </ul>
          )
        }
      </LoadState>
    </div>
  );
}

function OfferCard({ offer, onEdit, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [label, variant] = OFFER_STATUS[offer.status] ?? [
    offer.status,
    "muted",
  ];

  const act = (fn) => async () => {
    setBusy(true);
    setError("");
    try {
      onChanged(await fn(offer._id));
    } catch (err) {
      setError(errorMessage(err, "Could not update the offer."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      className="rounded-2xl border bg-white p-4 shadow-sm"
      data-testid={`offer-${offer._id}`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{offer.title}</p>
          {offer.terms ? (
            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
              {offer.terms}
            </p>
          ) : null}
          <p className="mt-1 text-xs font-medium text-[#8a3a0a]">
            For: {audienceLabel(offer)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {`Valid ${offer.validityDays ?? COUPON_VALIDITY_DAYS} days from when the customer gets it`}{" "}
            · updated {formatDate(offer.updatedAt)}
          </p>
        </div>
        <Badge variant={variant}>{label}</Badge>
      </div>
      {offer.status === "rejected" && offer.rejectionReason ? (
        <p className="mt-3 rounded-lg bg-[#FCE9E4] p-2.5 text-sm text-brand-maroon">
          Yulo&apos;s note: {offer.rejectionReason}
        </p>
      ) : null}
      {offer.status === "pending_review" ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Yulo is checking this offer. It goes live once approved.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onEdit} disabled={busy}>
          <Pencil aria-hidden="true" /> Edit
        </Button>
        {offer.status === "draft" || offer.status === "rejected" ? (
          <Button size="sm" onClick={act(offersApi.submit)} disabled={busy}>
            Submit for review
          </Button>
        ) : null}
        {offer.status === "approved" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={act(offersApi.pause)}
            disabled={busy}
          >
            Pause
          </Button>
        ) : null}
        {offer.status === "paused" ? (
          <Button size="sm" onClick={act(offersApi.resume)} disabled={busy}>
            Resume
          </Button>
        ) : null}
      </div>
      <FormError message={error} />
    </li>
  );
}

function OfferForm({ offer, onSaved, onCancel }) {
  const [f, setF] = useState({
    title: offer?.title ?? "",
    terms: offer?.terms ?? "",
    targetGender: offer?.targetGender ?? "all",
    ageMin: offer?.ageMin ?? "",
    ageMax: offer?.ageMax ?? "",
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const live =
    offer && (offer.status === "approved" || offer.status === "paused");
  const set = (k) => (e) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: "" }));
  };

  async function save(e) {
    e.preventDefault();
    const found = validateOffer(f);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError("");
    try {
      onSaved(
        offer
          ? await offersApi.update(offer._id, offerBody(f))
          : await offersApi.create(offerBody(f)),
      );
    } catch (err) {
      setError(errorMessage(err, "Could not save the offer."));
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{offer ? "Edit offer" : "New offer"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} noValidate className="space-y-4">
          <TextField
            id="offer-title"
            label="Title"
            placeholder="20% off any haircut"
            value={f.title}
            onChange={set("title")}
            error={errors.title}
            maxLength={120}
          />
          <div>
            <Label htmlFor="offer-terms">Terms (optional)</Label>
            <textarea
              id="offer-terms"
              rows={4}
              maxLength={2000}
              value={f.terms}
              onChange={set("terms")}
              placeholder="Weekdays only. One coupon per visit."
              className="mt-2 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            {errors.terms ? (
              <p className="mt-1.5 text-xs text-red-600">{errors.terms}</p>
            ) : null}
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Who is this offer for?</legend>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Who is this offer for?">
              {AUDIENCES.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={f.targetGender === a.value}
                  onClick={() => setF((x) => ({ ...x, targetGender: a.value }))}
                  className={
                    f.targetGender === a.value
                      ? "rounded-full border border-[#D9480F] bg-[#FFF3E0] px-4 py-1.5 text-sm font-semibold text-[#D9480F]"
                      : "rounded-full border border-input bg-white px-4 py-1.5 text-sm"
                  }
                >
                  {a.label}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
              <TextField
                id="offer-age-min"
                label="Minimum age (optional)"
                inputMode="numeric"
                placeholder="Any"
                value={f.ageMin}
                onChange={set("ageMin")}
                error={errors.ageMin}
              />
              <TextField
                id="offer-age-max"
                label="Maximum age (optional)"
                inputMode="numeric"
                placeholder="Any"
                value={f.ageMax}
                onChange={set("ageMax")}
                error={errors.ageMax}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Only customers who match get this offer. Customers who haven&apos;t told us their gender or age only get offers for everyone, at any age.
            </p>
          </fieldset>
          <p className="text-sm text-muted-foreground">
            Customers can use each coupon for {COUPON_VALIDITY_DAYS} days from
            when they get it.
          </p>
          {live ? (
            <p
              role="note"
              className="rounded-lg bg-[#FFF3E0] p-3 text-sm text-[#8a3a0a]"
            >
              Saving changes sends this offer back to Yulo for review. Customers
              won&apos;t get it until it&apos;s approved again.
            </p>
          ) : null}
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : offer ? "Save changes" : "Save as draft"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
