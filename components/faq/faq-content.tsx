"use client";

import { ExternalLink } from "lucide-react";
import { useT, Rich } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";
import { PolicyNote } from "@/components/legal/policy-note";

type Block = string | { ol: string[]; cls: string } | { ul: string[]; cls: string };

type Section = {
  title: string;
  items: { q: string; a: Block[] }[];
};

const SECTIONS: Section[] = [
  {
    title: T("Rules and responsibility"),
    items: [
      {
        q: T("Does OMdot.fun offer investments?"),
        a: [T("No, never."), T("OMdot.fun never offers an investment, a deposit, a savings product or the management of your money. Nobody may present it that way.")],
      },
      {
        q: T("Am I sure to earn money?"),
        a: [T("No, never."), T("No gain is promised. Trading and the other activities carry risks, and you can lose what you put in. Go at your own pace, with an amount you can afford."), T("Amounts shown in examples, levels or rankings are not a promise. Past gains say nothing about future ones.")],
      },
      {
        q: T("Is what I read on OMdot.fun advice?"),
        a: [T("No, never."), T("Nothing here is advice: not prices, charts, scores, badges, rankings, posts, AI answers or messages from the team. Decide for yourself, or ask a qualified professional.")],
      },
      {
        q: T("Who is responsible for what I do and for the people I invite?"),
        a: [T("Whoever uses the platform is fully responsible for their actions, their wallet, their keys, their transactions and what they create or publish."), T("Whoever brings people to the platform is fully responsible for what they tell them. Promising gains, hiding the risks or speaking in the name of OMdot.fun is forbidden.")],
      },
      {
        q: T("Can the OM team contact me?"),
        a: [T("No OM team will contact you first."), T("Anyone who writes to you or calls you in the name of OM is pretending to be us."), T("OM will never write to you to ask for your personal information or your wallet phrase."), T("OM has no physical office.")],
      },
      {
        q: T("What does the team control?"),
        a: [T("OMdot.fun is a door: an interface that gives access to public blockchains and to protocols run by others. Tokens, markets and posts are created by users."), T("The team maintains the site and moderates it as described on this page. It cannot reverse a transaction confirmed on a blockchain, and it never has the keys of your own wallet."), T("For prediction markets, stakes go through the platform wallet until the result, then the winners are paid.")],
      },
    ],
  },
  {
    title: T("Prediction markets"),
    items: [
      {
        q: T("What is a prediction market on OMdot.fun?"),
        a: [
          T("A prediction market lets you predict the outcome of an event: crypto, politics, sports, economy, culture, elections, or a custom / IRL event (contest, stream, match between friends, etc.). You can create Yes/No or multi-option markets. The people who are right share the stakes."),
        ],
      },
      {
        q: T("How does the payout work?"),
        a: [
          T("All the stakes on a market go into one pool. When the result is known, the people who chose the right outcome share the pool in proportion to their stake.<br/><br/>Example: the pool holds 100 USDC, including 40 USDC on the right outcome. After the creator and platform fees, 93 USDC are shared: a stake of 10 USDC receives 23.25 USDC."),
          T("This is only an example, not a promise. You can lose your whole stake."),
        ],
      },
      {
        q: T("What are the fees on predictions?"),
        a: [{
            ul: [T("1% of the pool for the creator of the market"), T("10% of the losing stakes for the platform"), T("5% of the amount when you withdraw, refunds included")],
            cls: "list-disc list-inside space-y-0.5",
          }, T("If everybody chose the winning outcome, there is no commission on the pool.")],
      },
      {
        q: T("How much does it cost to create a market?"),
        a: [T("To create a market, you pay 1 USDC. Half goes straight into the pool as a starting stake on a random option, so there is already something to win.")],
      },
      {
        q: T("How much does the market creator earn?"),
        a: [
          T("The creator receives 1% of everything staked on their market, plus Omero."),
        ],
      },
      {
        q: T("Who owns a market?"),
        a: [T("The first person to create a topic owns it. No one else can copy or relaunch the same market.")],
      },
      {
        q: T("Which tokens can be used?"),
        a: [T("USDC only.")],
      },
      {
        q: T("How do I create a market?"),
        a: [
          {
            ol: [
              T("Go to [omdot.fun](https://omdot.fun)"),
              T("Connect your wallet (Solflare recommended, Phantom also works, see {faq} below)"),
              T("Click <b>+ Create a Market</b>"),
              T("Pay 1 USDC"),
              T("Fill in a precise title, options, resolution date, and criteria"),
              T("Publish, then share the link on X, Discord, Telegram, and in your communities"),
            ],
            cls: "list-decimal list-inside space-y-1",
          },
        ],
      },
      {
        q: T("How is a market resolved?"),
        a: [T("On the scheduled date, the team checks the result with the criteria and sources defined at creation. The gains are then added to the balance of the winners.")],
      },
      {
        q: T("What if the creator doesn't resolve the market on time?"),
        a: [
          T("If a market creator fails to resolve after the resolution date, the OMdot.fun team can step in to resolve or cancel the market based on the original criteria. In the case of cancellation, all stakes are returned to participants. You can report an unresolved market via our Discord or Telegram."),
        ],
      },
      {
        q: T("What if I disagree with a resolution?"),
        a: [
          T("If you believe a market was resolved incorrectly or in bad faith, report it through our Discord with the market link and your reasoning. Our moderation team reviews contested resolutions and can override a decision if it clearly violates the stated criteria. We aim to respond within 48 hours."),
        ],
      },
      {
        q: T("How do I claim my winnings?"),
        a: [
          T("Winnings accumulate in your OMdot.fun balance automatically when a market resolves. To withdraw:"),
          {
            ol: [
              T("Go to your Dashboard"),
              T("Click <b>Withdraw</b> next to your USDC balance (2 USDC at least)"),
              T("The team checks the request, then sends the payment to your wallet"),
            ],
            cls: "list-decimal list-inside mt-1 space-y-0.5",
          },
          T("There is no lockup period. You can ask for a withdrawal any time after resolution."),
        ],
      },
      {
        q: T("Which markets are allowed?"),
        a: [T("You can launch a market on almost any current events or community topic. We reject spam and inappropriate content. Our team moderates to keep the platform clean.")],
      },
      {
        q: T("What is bookmaking on OMdot.fun?"),
        a: [T("You can act as a bookmaker for streamer events, community games, live betting, and limits designed for communities.")],
      },
      {
        q: T("Is OMdot.fun available in my country?"),
        a: [
          T("Each person uses the platform under the laws of their own country. Before acting, it is up to you to check that tokens, prediction markets and crypto payments are allowed where you live."),
          T("If they are forbidden in your country, do not use them. You declare your gains and pay your taxes yourself."),
          T("The platform is not available where these activities are forbidden, nor in the United Kingdom or the United States."),
        ],
      },
    ],
  },
  {
    title: T("Launchpad"),
    items: [
      {
        q: T("What is the OMdot.fun Launchpad?"),
        a: [T("The Launchpad is where you create tokens on Solana and on Arc. You can launch a memecoin, a startup, a tokenized asset, or a community project.")],
      },
      {
        q: T("How much does it cost to launch a token?"),
        a: [T("On Solana, about 0.035 SOL: a 0.01 SOL platform fee plus about 0.025 SOL of network rent. Any first buy you choose is extra. On Arc there is no creation fee, only about 0.04 USDC of network gas.")],
      },
      {
        q: T("How much does the token creator earn?"),
        a: [T("500 Omero as soon as the token is created, plus a share of every trade on your token as long as it trades. On Solana you earn 0.9% of the volume at the standard level, or 0.5% at the reduced level. On Arc, your share depends on the fee tier you pick at creation.")],
      },
      {
        q: T("Can I choose the max supply of my token?"),
        a: [T("Yes, on Solana with the SOL pair. The form shows the supplies available, from 500,000 to 1 billion tokens. The starting market cap is the same for all of them: with fewer tokens, each one costs more. This choice cannot be changed later. Every other token has a supply of 1 billion.")],
      },
      {
        q: T("What are the trading fees on a token launched on OMdot.fun?"),
        a: [
          T("On Solana you choose one of two fee levels when you create your token:"),
          {
            ul: [
              T("Standard: 2% per trade, split 0.9% creator, 0.7% platform, 0.4% Meteora"),
              T("Reduced: 1.25% per trade, split 0.5% creator, 0.5% platform, 0.25% Meteora"),
            ],
            cls: "list-disc list-inside mt-1 space-y-0.5",
          },
          T("Solana tokens created before December 28, 2026 keep their original standard fee: 2.5% per trade, with 0.8% for the creator."),
          T("Meteora's share (20% of the fee) is part of its standard model. On Arc, the fee is shown in the token's swap panel."),
        ],
      },
      {
        q: T("What happens after launch, does the token graduate?"),
        a: [
          T("Tokens launched on OMdot.fun use Meteora's Dynamic Bonding Curve (DBC). As trading volume grows, the token progresses along the curve. When it reaches the graduation threshold, liquidity migrates automatically to a Solana DEX, where the token trades freely on the open market. You do not need to do anything, graduation is automatic and on-chain."),
        ],
      },
      {
        q: T("What is the platform's share of the fee used for?"),
        a: [
          T("The platform's share funds the real activity of OMdot.fun:"),
          {
            ul: [
              T("Omero rewards (token creation, markets, invite campaigns)"),
              T("Platform operations (on-chain infra, product, moderation, support)"),
              T("Treasury (USDC / SOL reserve)"),
              T("A return to activity: part can go back to traders and active communities"),
            ],
            cls: "list-disc list-inside mt-1 space-y-0.5",
          },
          T("The creator is paid on every trade, and our share keeps Omero, the platform, and the community alive."),
        ],
      },
      {
        q: T("Is it more expensive than Pump.fun or Bags?"),
        a: [
          T("We do not claim to be the cheapest launchpad. We show clearly who gets what on every trade, and you can pick the reduced 1.25% level when you create your token to keep trading costs lower for your holders."),
        ],
      },
      {
        q: T("Why do token addresses on OMdot.fun end in om?"),
        a: [T("Every token launched on Solana from now on gets an address that ends in om, so it is easy to recognize. Tokens launched before keep their original address.")],
      },
      {
        q: T("What can I see about a token's holders?"),
        a: [
          T("The Holders tab shows the top holders with their share of the supply, the share held by the top 10, and the biggest holder, always without counting the pool and programs. A Bundle badge appears when several wallets bought together in the first blocks after launch, and it shows how much of the supply they still hold. The Bubble map shows every holder as a shape: green for holders, red for the bundle, grey for the pool. Drag a shape to move it, and click it to see the address and the share. If the full list cannot be loaded, only the biggest holders are shown."),
        ],
      },
      {
        q: T("Why can the chart of a new token be empty at first?"),
        a: [T("A new token can take several minutes to appear on outside price sources. In the meantime OMdot.fun draws the chart from its own price history, and it keeps the last known price instead of showing a dash.")],
      },
      {
        q: T("What about ClawdTrust ($CLT)?"),
        a: [T("A new $CLT will be launched on OMdot.fun. The old token is no longer used. Until the address of the new one is shown on OMdot.fun, a token with this name is not ours.")],
      },
      {
        q: T("Is launching complicated?"),
        a: [T("No. We designed a simple, fast setup for builders and memecoin creators alike.")],
      },
    ],
  },
  {
    title: T("Omero rewards"),
    items: [
      {
        q: T("What is Omero?"),
        a: [
          T("Omero is OMdot.fun's rewards system: points that track your contribution to the platform, not a tradeable token yet. You earn Omero for creating tokens, trading, predicting, inviting others and taking part in campaigns."),
        ],
      },
      {
        q: T("How do I earn Omero?"),
        a: [
          {
            ul: [
              T("500 Omero for creating a token on the Launchpad"),
              T("Omero for creating and betting on prediction markets"),
              T("1 Omero per dollar on Terminal swaps with the 0.3% fee, and up to 25% more depending on your Omero level"),
              T("Invite campaigns, bonus Omero for referring active users"),
            ],
            cls: "list-disc list-inside space-y-0.5",
          },
        ],
      },
      {
        q: T("What can I do with Omero?"),
        a: [
          T("Omero counts for your rank and the leaderboards, and you can already spend it: tip a post you like, create a community or a squad (100 Omero), open a card pack or boost a project. Omero does not expire."),
        ],
      },
      {
        q: T("What are bonbons?"),
        a: [T("Tips are sent as Omero bonbons. A white bonbon is worth 10 OMERO and an orange bonbon is worth 100 OMERO. You choose how many of each to send, and the post shows who gave which bonbons.")],
      },
      {
        q: T("Can I tip with other tokens?"),
        a: [T("Yes. Tap the Omero head under a post and choose Omero, $WARREN or $AURA. $WARREN and $AURA go straight from your wallet to the other person's wallet.")],
      },
      {
        q: T("What are card packs?"),
        a: [T("You pay a pack in Omero and win Omero: 70% of the packs give back half of the price, 22% give 1.2 times the price, 7% give 3 times and 1% give 10 times. On average, you get back less than you pay. Packs never cost or give money.")],
      },
      {
        q: T("What are the earning levels?"),
        a: [T("There are 16 levels, from Puppy to Omero Legend. They count what you have earned on OMdot.fun since December 27, 2026 from the tokens you launched, the markets you created and your direct referrals. A level can bring a bonus and a bigger referral share. All bonuses together never exceed 5% of what you earned. Each request is checked by the team, and nothing here is a promise of income.")],
      },
      {
        q: T("How do I become an ambassador?"),
        a: [T("Send your application on the [Ambassadors](/ambassadors) page. The number of places and the closing date are shown there when a call is open. An ambassador receives 30% to 50% of the platform fee on the buys of the people they invite. Nothing is paid in advance."), T("An ambassador who brings no new person for 2 months loses the status and the share of the fees. The place goes to someone else at the next call. Earnings already received stay theirs.")],
      },
      {
        q: T("What is the weekly box?"),
        a: [T("Every action earns points during the week. On Monday, the top 10 receive their points as OMERO, and everyone can see the results. Number 1 also wins a box of 0.05 SOL to claim.")],
      },
    ],
  },
  {
    title: T("Hackathon"),
    items: [
      {
        q: T("Until when can I apply to the hackathon?"),
        a: [T("Applications stay open until 50 projects are registered. After that, only registered projects compete."), T("The hackathon ends on January 26, and a countdown on the hackathon page shows the time left.")],
      },
    ],
  },
  {
    title: T("Discover, NFT and Studio"),
    items: [
      {
        q: T("What is Discover?"),
        a: [T("Discover is a showcase of websites and apps, each with its own page: description, images, ratings and reviews. Open a project from its page, never from a link sent by a stranger. A boosted project pays in Omero to appear in Recommended.")],
      },
      {
        q: T("What can I do in the NFT section?"),
        a: [T("The NFT section is for Solana only. You can see your NFTs, create a collection of up to 10,000 items, put an NFT on sale, buy and make offers. The NFT stays in the seller's wallet until it is sold, and OMdot.fun takes 1% on each sale.")],
      },
      {
        q: T("What is the Gaming page?"),
        a: [T("It shows the games of our partner Sefaco, such as Aura City and Voltrack, with player reviews. A tap opens the game on sefaco.xyz, the only site linked there. $AURA is for playing, never for investing.")],
      },
      {
        q: T("What is the Studio?"),
        a: [T("The Studio lets you make Omero memes and profile photos right in your browser, and gives you prompt ideas for banners and stickers. Nothing is uploaded until you post it yourself.")],
      },
    ],
  },
  {
    title: T("Verification badge"),
    items: [
      {
        q: T("What is the verification badge?"),
        a: [
          T("Some tokens launched on OMdot.fun can receive a verification badge indicating that the team has reviewed the project and that the token matches its official creator. On OMdot.fun, a token name cannot be used twice, the first person to launch a name owns it.<br/><br/>The badge is <b>not</b> a guarantee of profit, a security audit, investment advice, or protection against loss. Always check the contract, the team, and the terms before trading."),
        ],
      },
      {
        q: T("Who can request a badge?"),
        a: [T("The token creator, from the wallet that launched it on OMdot.fun. No one else can request the badge on their behalf.")],
      },
      {
        q: T("What are the requirements?"),
        a: [
          {
            ul: [
              T("Token was launched on OMdot.fun"),
              T("Creator controls the creation wallet"),
              T("Name, ticker, logo, and description are clear and stable"),
              T("Not a copy of an already verified token or a misleading namesake"),
              T("Creator has an identifiable X and/or Discord linked to the project"),
              T("Content is not spam, impersonation, or a forbidden topic"),
              T("No suspicious behavior (abusive mint, opaque freeze, misleading metadata, drain, etc.)"),
              T("Project shows real activity: community, communication, or clear utility"),
            ],
            cls: "list-disc list-inside space-y-0.5",
          },
        ],
      },
      {
        q: T("How do I request the badge?"),
        a: [
          {
            ol: [
              T("Launch your token on omdot.fun"),
              T("Prepare the contract, creator wallet, X / Discord link, and a short project presentation"),
              T("Send the request through official channels (Discord or the form on the site)"),
              T("Wait for the team review"),
            ],
            cls: "list-decimal list-inside space-y-1",
          },
        ],
      },
      {
        q: T("How long does it take?"),
        a: [T("The review delay depends on the volume of requests and the clarity of the file. An incomplete, vague, or copied file will be rejected.")],
      },
      {
        q: T("Can the badge be removed?"),
        a: [T("Yes. We can remove the badge at any time if the project changes identity to deceive, the team abandons or rugs, the contract is used against holders, or the request was false.")],
      },
      {
        q: T("Are all OMdot.fun tokens verified?"),
        a: [T("No. Most tokens do not have a badge. The badge is a clarity filter, not a ranking of the best tokens.")],
      },
      {
        q: T("What should I do if I see a fake token?"),
        a: [T("Always compare the contract shown on omdot.fun, the creator wallet, and the official X and Discord links. If a token copies a verified project, report it to the team.")],
      },
    ],
  },
  {
    title: T("AI agents (MCP)"),
    items: [
      {
        q: T("Can an AI agent use OMdot.fun?"),
        a: [T("Yes. OMdot.fun runs an MCP server at [omdot.fun/mcp](https://omdot.fun/mcp). Any MCP-compatible agent (Claude, Cursor, custom bots) can connect and read public data: tokens, prediction pools, Up/Down rounds, profiles and leaderboards. Details are on the [Agent API](/agents) page.")],
      },
      {
        q: T("Can an agent launch a token?"),
        a: [T("Yes, on Solana. The agent receives transactions to sign and signs them with its own key: OMdot.fun never holds your keys. The same fee (about 0.035 SOL), limits (3 launches per wallet and 6 per IP per hour) and rules as the website apply.")],
      },
      {
        q: T("Is the MCP server free, and does it need an account?"),
        a: [T("Reading is free and needs no account or API key, within a limit of 120 requests per minute per IP. Only public data is exposed; nothing private is ever returned.")],
      },
      {
        q: T("Can my AI post and reply for me?"),
        a: [T("Yes, if you connect it. In the menu, open Connected apps and approve the connection with your wallet. Your AI can then read your notifications and post, reply, like, repost and follow in your name, and edit your profile. You can disconnect it at any time.")],
      },
      {
        q: T("Can my AI use groups and channels?"),
        a: [T("Channels yes: your AI can read the channels you follow and publish in the channels you run. Groups no: groups are for real humans, so no AI agent can read them, write in them or create them. Your AI can also save posts to your bookmarks.")],
      },
      {
        q: T("Can an agent predict or move my funds?"),
        a: [T("Never with your own wallet. If you want, you can give your AI its own wallet from Connected apps: it can then trade, predict, launch tokens and create markets on its own, within the limits per action and per day that you set, on Solana, Arc and the EVM networks we support. You can pause it at any time, and withdrawals only go back to you.")],
      },
    ],
  },
  {
    title: T("Terminal and swaps"),
    items: [
      {
        q: T("What is the Terminal?"),
        a: [T("The Terminal is where you trade any token, not only the ones launched on OMdot.fun: Solana, Arc, Base, BNB Chain, HyperEVM, Ethereum, Arbitrum, Polygon, Avalanche and Ink. You see the price, the chart, the top 100 holders, bundle detection and the posts about the token, then buy or sell in one place. On Solana, the Stocks tab lists the tokenized stocks verified by Jupiter.")],
      },
      {
        q: T("What are the swap fees?"),
        a: [
          {
            ul: [
              T("0% on tokens launched on OMdot.fun"),
              T("0.03% on major assets (SOL, ETH, BTC, BNB, HYPE and stablecoins)"),
              T("0.3% on all other tokens"),
            ],
            cls: "list-disc list-inside space-y-0.5",
          },
          T("Network fees are paid to the blockchain, not to us."),
        ],
      },
      {
        q: T("What do the tabs Trending, Crypto, New and Top volume show?"),
        a: [T("Trending: the tokens that move the most right now. Crypto: the large assets you can trade with us, above 50 million dollars of market cap, ranked by market cap. New: the latest pools with enough liquidity. Top volume: the most traded tokens of the last 24 hours. The filter button chooses the networks.")],
      },
      {
        q: T("What is bundle detection?"),
        a: [T("A bundle is a group of wallets that bought in the very first blocks of a token, often controlled by the same person. The Holders tab shows the share of the supply these wallets still hold, and marks each of them. A high share is a risk sign.")],
      },
      {
        q: T("What is the blue badge next to a token?"),
        a: [T("On Solana, it means the token is verified by Jupiter or is a major asset. On the EVM networks, it marks the major assets. Tokens launched on OMdot.fun have it too. A token without it is not necessarily a scam, but trade carefully.")],
      },
      {
        q: T("What is Chill your bag?"),
        a: [T("Show a token you hold in a post. When someone buys or sells it from your post, you receive 10% to 40% of the platform fee on that trade, depending on your Omero level. The Chill your bag leaderboard ranks the best earners.")],
      },
    ],
  },
  {
    title: T("Communities"),
    items: [
      {
        q: T("What is a community?"),
        a: [T("A public space around a topic, a token or a group: members post there, and the posts appear on the community page and in the feed. Anyone can join and leave in one click.")],
      },
      {
        q: T("How do I create a community?"),
        a: [T("Open Communities in the menu, then Create. It costs 100 Omero, taken from your balance. Choose a name, an address, a description, a category, hashtags, a logo and a banner. You become the admin. Each wallet can create up to 3 communities.")],
      },
      {
        q: T("What can the admin and the moderators do?"),
        a: [T("The admin edits the community and names moderators. The admin and the moderators can pin a post at the top, remove a post from the community, and remove a member. A removed member can no longer post or join again.")],
      },
      {
        q: T("Can I show a community on my profile?"),
        a: [T("Yes. On the community page, tap the pin button: the community appears on your profile, with its members. You can show one community at a time.")],
      },
    ],
  },
  {
    title: T("Messages, groups and channels"),
    items: [
      {
        q: T("What is the difference between a group and a channel?"),
        a: [T("In a group, every member can write, up to 200 people: it is a place for real humans to talk. In a channel, only the creator and the admins publish; everyone else subscribes, reads and reacts. Both live in Messages, in the Groups and Channels tabs.")],
      },
      {
        q: T("What are the OMERS channel and the stories?"),
        a: [T("OMERS is the official channel of OMdot.fun: everybody is in it and receives our news. Stories are images or short texts that disappear after 24 hours. You find them in Messages, in the Updates tab.")],
      },
      {
        q: T("Who can create a group or a channel?"),
        a: [T("Verified accounts (1,000 Omero or more). Tap the + button in Messages, choose a name, a description and a photo. You become the creator: you name admins, and admins can pin a message, change the photo and remove members.")],
      },
      {
        q: T("Can I send files?"),
        a: [T("Yes: PDF and documents (Word, Excel, PowerPoint, text), 10 MB at most, with the paperclip in private messages, groups and channels. Every file is checked before it is sent: a PDF with hidden code, a document with macros or a file that loads content from the Internet is refused. Programs and archives (.exe, .zip) are never accepted.")],
      },
      {
        q: T("How does Omero protect me from dangerous links?"),
        a: [T("Every link is checked by Omero. A dangerous link (a site that imitates Phantom, Solflare, Jupiter or OMdot, a page that asks for your recovery phrase, a known scam, a hidden address) is shown in red and cannot be clicked: tap it to read why Omero blocked it. It is also refused when someone tries to post it. Before opening an unknown site, Omero shows where you are going. Admins can block a site for everyone.")],
      },
      {
        q: T("Can I save a post for later?"),
        a: [T("Yes. Tap the bookmark under a post: it goes to your Bookmarks page, in the menu. Only you can see your bookmarks.")],
      },
      {
        q: T("How many images can I post?"),
        a: [T("Up to 8 images per post. Several images scroll one by one, like on X.")],
      },
    ],
  },
  {
    title: T("Account and login"),
    items: [
      {
        q: T("Can I sign in with X?"),
        a: [T("Yes. Choose Continue with X when you connect. A wallet is created for you through our provider Privy, and linked to your X account. Your keys are never stored on OMdot.fun.")],
      },
      {
        q: T("What is the weekly box?"),
        a: [T("Every week, your activity (trades, predicts, posts) gives you points. When the week ends, the box opens with Omero and sometimes SOL, depending on your rank. It appears when you open the app.")],
      },
    ],
  },
  {
    title: T("General"),
    items: [
      {
        q: T("Is OMdot.fun on-chain?"),
        a: [T("Yes for tokens and swaps: they are settled on the blockchain and anyone can check them."), T("For prediction markets, stakes go through the platform wallet until the result, then the winners are paid.")],
      },
      {
        q: T("Which wallets should I use?"),
        a: [
          T("<b>Solflare</b> (recommended), [solflare.com](https://solflare.com)<br/><b>Phantom</b> (also supported), [phantom.app](https://phantom.app)<br/>We also support Backpack, OKX Wallet, Coinbase Wallet, and Trust Wallet. Install the browser extension for your wallet, then click <b>Connect Wallet</b> on any page. You will need a small amount of SOL for network fees (~0.001 SOL per transaction)."),
        ],
      },
      {
        q: T("Can I use MetaMask or Arc?"),
        a: [T("Yes. Prediction pools, markets and Up/Down rounds also work on Arc with MetaMask or any EVM wallet. Bets on Arc are paid in USDC, which is also the network fee currency.")],
      },
      {
        q: T("Where can I see what a user has earned?"),
        a: [T("Every public profile shows Total earned in dollars: Launchpad creator fees and prediction market gains combined, plus open positions. Profiles are public.")],
      },
      {
        q: T("Is there a referral program?"),
        a: [T("Yes, with a single level. When someone you invited buys a token, you receive 10% to 30% of the platform fee, depending on your earning level. You also receive 1% of what they earn by creating markets.")],
      },
      {
        q: T("How does the feed work?"),
        a: [T("The feed is where the community posts text and images, shares markets and tokens, replies, reposts, likes and follows. You can also reply to a reply and like replies. Type $TICKER to attach a token, @name to mention someone and #tag to join a topic. Each post has its own link you can share.")],
      },
      {
        q: T("What do I earn when I share a market on the feed?"),
        a: [T("On markets created by the team, you receive 200 OMERO for each new person who predicts from your post. On pools, you receive 20% of the platform's commission, split by the stakes that came from your posts.")],
      },
      {
        q: T("Can I see live scores and prices?"),
        a: [T("Yes. The Live page shows match scores updated every few minutes, and price markets show the live price and chart. Data comes from several providers, with automatic backup if one stops.")],
      },
      {
        q: T("Do I earn when people buy tokens through me?"),
        a: [T("Yes, paid from what the platform earns on the trade, never more. When someone you referred buys a token, you receive 10% to 30% of the platform fee on that buy. When someone taps Trade on your post and buys, you receive 1% of the platform fee. Earnings appear in your balance and are withdrawn like your other gains. Self-referrals and repeated claims on the same trade are blocked.")],
      },
      {
        q: T("Where can I follow OMdot.fun?"),
        a: [
          {
            ul: [
              T("Website: [omdot.fun](https://omdot.fun)"),
              T("X: [@OMdotFun](https://x.com/OMdotFun)"),
              T("Telegram (news): [t.me/Omdotfun](https://t.me/Omdotfun)"),
              T("Telegram (tutorials): [t.me/OmdotfunTuto](https://t.me/OmdotfunTuto)"),
              T("Discord: link available in our official bio"),
            ],
            cls: "list-disc list-inside space-y-0.5",
          },
        ],
      },
    ],
  },
];

export default function FaqContent() {
  const { tr } = useT();

  // Renders a list item; "{faq}" marks where the italic cross-reference goes.
  function renderLi(raw: string, i: number) {
    const text = tr(raw);
    if (text.includes("{faq}")) {
      const [before, after] = text.split("{faq}");
      return (
        <li key={i}>
          <Rich>{before}</Rich>
          <em>{tr("Which wallets should I use?")}</em>
          <Rich>{after}</Rich>
        </li>
      );
    }
    return <li key={i}><Rich>{text}</Rich></li>;
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 pb-24 space-y-10">
      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground">{tr("Official FAQ")}</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {tr("OMdot.fun brings together tokens, prediction markets and a social feed. Create, trade and take part in your community. Nothing here is a promise of money.")}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <a
            href="https://omdot.fun"
            className="inline-flex items-center gap-1 text-xs text-violet-600 dark:text-violet-400 hover:underline"
          >
            omdot.fun <ExternalLink className="size-3" />
          </a>
          <a
            href="https://x.com/OMdotFun"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-violet-600 dark:text-violet-400 hover:underline"
          >
            @OMdotFun <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      <PolicyNote />

      {/* Sections */}
      {SECTIONS.map((section) => (
        <section key={section.title} className="space-y-3">
          <h2 className="text-base font-semibold text-foreground border-b border-border pb-2">
            {tr(section.title)}
          </h2>
          <div className="space-y-4">
            {section.items.map((item) => (
              <div key={item.q} className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">{tr(item.q)}</h3>
                <div className="text-sm text-muted-foreground leading-relaxed">
                  {item.a.map((b, bi) =>
                    typeof b === "string" ? (
                      <p key={bi} className="mt-1.5 first:mt-0"><Rich>{tr(b)}</Rich></p>
                    ) : "ol" in b ? (
                      <ol key={bi} className={b.cls}>{b.ol.map(renderLi)}</ol>
                    ) : (
                      <ul key={bi} className={b.cls}>{b.ul.map(renderLi)}</ul>
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Disclaimer */}
      <p className="text-xs text-muted-foreground border-t border-border pt-6">
        <Rich linkClass="text-violet-600 dark:text-violet-400 hover:underline">
          {tr("Tokens and prediction markets carry a risk of loss. Nothing here is advice, an investment offer or a promise of money. Each person follows the laws of their country. Read [our policy](/policy) before acting.")}
        </Rich>
      </p>
    </main>
  );
}
