CREATE TABLE "cards" (
	"card_id" text PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"due_day" smallint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customers_name_key_unique" UNIQUE("name_key"),
	CONSTRAINT "customers_due_day_check" CHECK ("customers"."due_day" IN (5, 10, 15, 20, 25)),
	CONSTRAINT "customers_name_length_check" CHECK (char_length("customers"."name") BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_customer_id_idx" ON "cards" USING btree ("customer_id");