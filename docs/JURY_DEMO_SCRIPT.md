# AgriConnentor — 5-Minute Hackathon Jury Demo Script

**Total runtime:** 5 minutes (0:00 – 5:00)  
**Environment:** Local backend (`http://127.0.0.1:8080`) + Vite frontend (`http://127.0.0.1:5173`) with PostgreSQL `agriconnentor` demo seed loaded (`.\scripts\start-backend.ps1` and `.\scripts\start-frontend.ps1`).  
**Browser setup tip:** Open **two separate browser profiles** (or Chrome + Edge/Incognito) so Seller and Buyer/Transporter sessions stay independent without sharing cookies. Enter your local demo password manually at login; never hardcode or display passwords on screen.

---

## 0:00 – 0:35 | Hook & Market Prices (Transparency First)

**Talking point:**
> "Smallholder farmers in India lose margin twice: once from opaque mandi pricing, and again from post-harvest spoilage when produce sits unsold. AgriConnentor connects farmers, buyers, and regional transporters in one transparent, role-aware workflow—with zero hidden fees and explicit separation between produce revenue and freight."

**Live clicks:**
1. Start on `/` (Landing page) — point out the language switcher (**English / తెలుగు / हिन्दी**) and live **Backend connected** indicator.
2. Click **Log in** (`/login`), select **Seller** (`seller01@demo.agriconnentor.local` — Ramesh, Eluru Farm) via the quick-fill role picker, enter your local demo password, and sign in.
3. Click **Market prices** (`/prices`) in the left sidebar.
   - Show the **Andhra Pradesh + Telangana** default feed, normalized per `KG`, and the **Market price history** SVG chart.
   - Explicitly note: *"Demonstration rows are clearly labelled synthetic data; official regional CSVs can be imported by a local admin."*

---

## 0:35 – 1:25 | Farmer Listing, Price Reference & Harvest Urgency

**Talking point:**
> "Farmers never fly blind on price—and buyers see perishable harvest windows immediately so urgent crops clear before they spoil."

**Live clicks:**
1. Click **My produce** (`/listings`) or **Sell my produce** (`/listings/new`).
2. Highlight Ramesh's published **Tomato** listing (*Fresh tomatoes from Eluru*, `1000 KG` at `₹24/KG`) and its **comparable market reference** banner showing how the asking price compares to the local modal price (`₹30/KG`).
3. Point out the **Sale-by date** and **Harvest Urgency** tiering (`Urgent · sell within 0–2d`, `Sell soon · 3–5d left`, `Fresh · >5d window`) designed to prioritize perishables and prevent post-harvest loss.
4. Briefly open **Price alerts** (`/alerts`) to show optional price suggestions when market modal references shift—*"suggestions never overwrite a farmer's price automatically."*

---

## 1:25 – 2:30 | Competing Buyer Offers & Best-Combo Advisor

**Talking point:**
> "Instead of locking into the first phone call, farmers receive competing offers, reserve partial allocations safely, and compare revenue before committing."

**Live clicks:**
1. Switch to **Browser Profile 2** (Buyer `buyer01@demo.agriconnentor.local` — Suresh, Krishna Supply).
2. Open **Marketplace** (`/marketplace`) → filter by **Tomato** → click **View produce** on Ramesh's Eluru Tomatoes (`/marketplace/:id`).
   - Point out the **privacy boundary**: buyers see district/pickup area, never the farmer's exact private address or coordinates until authorized.
3. Submit an offer in **Make a buyer offer** (e.g., `600 KG` at `₹25/KG`) → click **Submit offer**.
   - *(Optional 10-second boost if a second buyer profile/account `buyer02` or `both01` is ready: submit a competing offer for `500 KG` at `₹26/KG`.)*
4. Switch back to **Browser Profile 1 (Seller Ramesh)** → open **My produce** → click **Offers** (`/listings/:id/offers`).
   - Compare requested quantities, offered price per unit, and **Potential revenue**, plus the **Offer Advisor** summary for maximizing allocation across remaining stock.
   - Enter a reserve quantity (try a partial allocation if testing buyer approval, or full requested quantity) and click **Shortlist and reserve**.

---

## 2:30 – 3:15 | Two-Stage Mutual Confirmation (Zero Ambiguity)

**Talking point:**
> "A shortlist is only a temporary reservation—never a binding order. Both parties must independently confirm the exact same agreement version."

**Live clicks:**
1. In **Browser Profile 2 (Buyer)**, open **My offers** (`/offers`).
   - If the seller proposed a partial allocation, click **Approve allocation**.
   - Click **Start phone negotiation** → redirects to `/agreements/:id`.
2. Show the **Current terms** card, **Authorized parties** contact details, **Term history** revisions, and the explicit notice: *"Produce amount … Transport is recorded separately."*
3. Click **Confirm version 1** as Buyer → status stays `AWAITING_CONFIRMATION` ("Waiting for seller confirmation").
4. Switch to **Browser Profile 1 (Seller)** → open **Agreements** (`/agreements`) → **Review terms** (`/agreements/:id`) → click **Confirm version 1**.
   - Immediately transitions to a single confirmed order (`/orders/:id`) with locked produce pricing and an auditable **Order progress** timeline.

---

## 3:15 – 4:20 | Destination-Aware Transporter, 3-Stage OTP & Live/Simulated Map

**Talking point:**
> "Logistics stay separate and accountable: the seller matches available fleet capacity in the pickup district, and every physical hand-off is gated by a 3-stage OTP."

**Live clicks:**
1. As **Seller**, click **Transport** (`/transport`) → select the confirmed order from the dropdown.
2. Review eligible transporters (e.g., **Raghu**, `MINI_TRUCK`, capacity in `KG`/`TONNE`, and served districts) → click **Record agreed transport terms**.
3. Enter pickup/delivery details, freight charge (e.g., `₹1,800`), and payer (`BUYER` or `SELLER`) → click **Create proposal** → click **Open shipment** (`/shipments/:id`).
4. Execute the **3-Stage OTP Hand-off** (switching or demonstrating Seller / Buyer / Transporter actions):
   - **Stage 1 (Assignment):** Seller clicks **Issue assignment OTP** → Transporter verifies `TRANSPORTER_ASSIGNMENT` code (shipment moves to `ASSIGNED`). *(If `BUYER` pays freight, Buyer clicks **Approve freight** first.)*
   - **Stage 2 (Pickup):** Seller clicks **Issue pickup OTP** → Transporter verifies `PICKUP` code → clicks **Start transit** (`IN_TRANSIT`).
5. On **Live shipment map** (`/shipments/:id`):
   - Click **Advance labelled simulated route (1/4)** (or show real device GPS toggle on a secure origin) to display the marker moving between pickup and delivery on the Leaflet OpenStreetMap canvas, with the explicit `SIMULATED · DEMO POSITION` badge.
6. **Stage 3 (Delivery):** Buyer clicks **Issue delivery OTP** → Transporter verifies `DELIVERY` code → shipment reaches `DELIVERED`.

---

## 4:20 – 5:00 | Transaction Economics & Simulated Payment Close

**Talking point:**
> "At settlement, there's zero confusion over who owes what: produce obligations and freight obligations remain cleanly separated, with every rupee auditable."

**Live clicks:**
1. Open the confirmed order (`/orders/:id`) to show the completed **Order progress** timeline (`CONFIRMED` → `TRANSPORT_PENDING` → `TRANSPORT_ASSIGNED` → `IN_TRANSIT` → `DELIVERED`).
2. Open **Payments** (`/payments`) as Buyer.
   - Highlight the **DEMO / SIMULATED — no real money moved** badge.
   - Show the separate **Produce payment** and **Transport charge** rows, buyer total / seller proceeds breakdown, check **"I understand this is a simulated payment only"**, and click **Record demo payment**.
3. **Closing summary (15 seconds):**
   - *"From mandi price discovery and harvest urgency to competing offers, two-party versioned confirmation, 3-stage OTP logistics, and separated produce/freight settlement—AgriConnentor gives farmers, buyers, and transporters one trustworthy rail built for India's regional trade."*
