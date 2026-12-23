import React from 'react';
import { TICKET_INFO, TICKET_TYPES } from '../../shared/rules.js';

export default function Rules({ onClose }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label="How to play" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2>How to play</h2><button onClick={onClose} aria-label="Close">Close</button></div>
        <div className="modal-body">
          <p>Each player is secretly given one number from 1 to 100. No two players share a number, and nobody can see theirs. Your goal is to score the most points by guessing numbers correctly, yours included, while keeping yours hidden.</p>
          <h3>Gathering clues</h3>
          <p>You start with one ticket of each type. To make contact, you and a partner each enter a contact room and play the same ticket type. Both of you see the clue. It describes your two numbers together, so you must work out which belongs to whom. There are two contact rooms, so others may have to wait their turn.</p>
          <ul className="tick-list">
            {TICKET_TYPES.map((t) => (
              <li key={t}><span className={`chip t-${t}`}>{TICKET_INFO[t].symbol}</span><b>{TICKET_INFO[t].label}</b> {TICKET_INFO[t].blurb}</li>
            ))}
          </ul>
          <p>You can buy one extra set of tickets. It costs points, set by the host. You may also message anyone privately. Whether to share, hide or lie about clues is up to you.</p>
          <h3>Scoring</h3>
          <ul>
            <li>Your own number: +5 if right, −5 if wrong, 0 if blank.</li>
            <li>Each other player’s number: +1 if right, −1 if wrong, 0 if blank.</li>
            <li>Bonus +5 for getting every number right, yours included.</li>
            <li>−1 for each other player who correctly guesses your number.</li>
            <li>Extra ticket set: −1 point (host can change this).</li>
          </ul>
          <p>When the investigation timer ends, everyone fills in their answer sheet. Highest score wins. Scores belong to each game only and never carry over.</p>
          <p className="fine">Rules adapted from the season 1 “Secret Number” match of The Devil’s Plan. Pieces and elimination are replaced by simple points, and chat, timers and the note-taking board are additions for online play.</p>
        </div>
      </div>
    </div>
  );
}
