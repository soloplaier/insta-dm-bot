# Insta DM Bot — Setup Guide

Free, self-hosted Instagram comment-to-DM automation.
When someone comments your trigger keyword (e.g. "duck") on any post,
the bot automatically DMs them with your store link.

---

## Prerequisites

- An **Instagram Professional account** (Business or Creator)
- A **Facebook Page** connected to that Instagram account
- A **Meta Developer account** (free) at https://developers.facebook.com

---

## Step 1 — Create a Meta App

1. Go to https://developers.facebook.com/apps/
2. Click **Create App**
3. Choose **Business** type → Next
4. Name it (e.g. "My DM Bot") and select your Business portfolio → Create
5. On the app dashboard, find **Instagram** and click **Set Up**
6. Under **Instagram API with Instagram Login**, click **Set Up**

## Step 2 — Get Your Instagram Account ID

1. In your app dashboard, go to **Instagram > API Setup**
2. Under **Generate Access Tokens**, connect your Instagram Business account
3. Click **Generate Token** — copy the **User Token** (this is your `INSTAGRAM_ACCESS_TOKEN`)
4. Your **Instagram Business Account ID** is shown on the same page — copy it (this is `INSTAGRAM_ACCOUNT_ID`)

> For a long-lived token (60 days), exchange the short-lived token:
> ```
> GET https://graph.instagram.com/access_token
>   ?grant_type=ig_exchange_token
>   &client_secret=YOUR_APP_SECRET
>   &access_token=YOUR_SHORT_LIVED_TOKEN
> ```

## Step 3 — Set Up Webhooks

1. In your app dashboard, go to **Webhooks** (left sidebar)
2. Select **Instagram** from the dropdown
3. Click **Subscribe to this topic**
4. For **Callback URL**: enter `https://YOUR-DEPLOYED-URL/webhook`
5. For **Verify Token**: enter the same value as `VERIFY_TOKEN` in your `.env`
6. Click **Verify and Save**
7. Subscribe to the **comments** field

## Step 4 — Required Permissions

Your app needs these permissions (request via App Review if in Development mode):

- `instagram_manage_comments` — to receive comment webhooks
- `instagram_manage_messages` — to send DMs
- `pages_manage_metadata` — for webhook subscriptions

> **Development mode**: While in development, the bot works with your own
> Instagram account and any test accounts you add. To go live for all users,
> submit for App Review.

## Step 5 — Deploy the Bot

### Option A: Render (free tier)

1. Push this project to a GitHub repo
2. Go to https://render.com → New → Web Service
3. Connect your repo
4. Set **Build Command**: `npm install`
5. Set **Start Command**: `npm start`
6. Add your environment variables (from `.env.example`)
7. Deploy — use the Render URL as your webhook callback

### Option B: Railway (free tier)

1. Go to https://railway.app → New Project → Deploy from GitHub
2. Connect your repo
3. Add environment variables in the Settings tab
4. Railway auto-detects Node.js and deploys
5. Use the Railway URL as your webhook callback

### Option C: Local with ngrok (for testing)

```bash
# Terminal 1
npm start

# Terminal 2
ngrok http 3000
```

Use the ngrok HTTPS URL as your webhook callback.

## Step 6 — Configure the Bot

1. Open your deployed URL in a browser (the dashboard)
2. Set your trigger keyword, DM message, and store link
3. Click Save

That's it! When someone comments your keyword on any of your posts,
they'll automatically receive a DM with your store link.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Webhook not verifying | Check `VERIFY_TOKEN` matches in both `.env` and Meta dashboard |
| DMs not sending | Ensure `instagram_manage_messages` permission is approved |
| No comment events | Check you subscribed to the `comments` field in Webhooks |
| Bot only works for you | App is in Development mode — submit for App Review to go live |
| Token expired | Exchange for a long-lived token (60 days), then refresh it |

---

## Cost

- **Meta API**: Free
- **Render/Railway**: Free tier available
- **This bot**: Open source, self-hosted, no fees
