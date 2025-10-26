# MyToken Frontend

A Vite + React dashboard for the deployed `MyToken` ERC-20 contract found in `../contracts/MyToken.sol`.  
It connects to any EVM network supported by MetaMask (or another injected wallet) and lets you:

- Inspect token metadata (name, symbol, decimals, total supply)
- View the connected wallet balance
- Send MTK to another address via the standard `transfer` function

## Prerequisites

- Node.js 18+
- A browser wallet (MetaMask, Rabby, Taho, etc.)
- A deployed instance of `MyToken` (use the Hardhat scripts in the repository root)

## Setup

```bash
cd frontend
npm install
cp .env.example .env
# edit .env with the deployed address and (optionally) network/RPC info
npm run dev
```

Then open the printed URL (usually http://localhost:5173) and connect your wallet.

## Environment variables

| Name | Required | Description |
| --- | --- | --- |
| `VITE_CONTRACT_ADDRESS` | ✅ | Address of the deployed `MyToken` contract. |
| `VITE_TARGET_CHAIN_ID` | optional | Numeric chain ID the UI expects (shows a warning if the wallet is on another network). |
| `VITE_PUBLIC_RPC_URL` | optional | Public RPC endpoint for read-only calls before a wallet connects. Helpful for hosted deployments. |

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload. |
| `npm run build` | Build the production bundle. |
| `npm run preview` | Preview the production build locally. |

## Wallet UX tips

- Hit **“Add to wallet”** in the Token overview panel after connecting. This calls `wallet_watchAsset`, so MetaMask knows MTK’s name/decimals and the transaction pop-up shows the correct symbol instead of “Unknown”.
- If the button is disabled, wait for the metadata to finish loading or ensure the contract address/RPC are configured correctly.

## Updating the ABI

`src/abi/myToken.ts` contains the minimal ABI required by the UI (metadata, balance, transfer).  
If you extend `MyToken.sol` with new functionality, add the relevant function fragments there so the front end can call them.
