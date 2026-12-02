import { validateAgentCommands } from '../lambda/api/agentHandler';

describe('validateAgentCommands', () => {
  const currentItinerary = {
    days: [
      {
        dayName: 'Saturday',
        date: '2026-09-05',
        timeSlots: [
          {
            period: 'Morning',
            activities: [
              { title: 'Morning Walk', time: '9:00 AM', eventId: '100' },
            ],
          },
        ],
      },
    ],
  };

  const availableEvents = [
    { SK: 'EVENT#2026-09-05#valid-event-1', name: 'Valid Event 1' },
    { SK: 'EVENT#2026-09-05#valid-event-2', name: 'Valid Event 2' },
  ];

  test('preserves valid ADD and SWAP commands when eventId is in available events', () => {
    const rawCommands = [
      { type: 'ADD', dayIdx: 0, slotIdx: 0, actIdx: 1, eventId: 'valid-event-1' },
      { type: 'REMOVE', dayIdx: 0, slotIdx: 0, actIdx: 0 },
      { type: 'SWAP', dayIdx: 0, slotIdx: 0, actIdx: 0, eventId: 'valid-event-2' },
    ];

    const result = validateAgentCommands(rawCommands, currentItinerary, availableEvents);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ type: 'ADD', dayIdx: 0, slotIdx: 0, actIdx: 1, eventId: 'valid-event-1' });
    expect(result[1]).toEqual({ type: 'REMOVE', dayIdx: 0, slotIdx: 0, actIdx: 0 });
    expect(result[2]).toEqual({ type: 'SWAP', dayIdx: 0, slotIdx: 0, actIdx: 0, eventId: 'valid-event-2' });
  });

  test('drops ADD/SWAP commands referencing unknown event IDs not in the database', () => {
    const rawCommands = [
      { type: 'ADD', dayIdx: 0, slotIdx: 0, actIdx: 1, eventId: 'hallucinated-event-999' },
      { type: 'SWAP', dayIdx: 0, slotIdx: 0, actIdx: 0, eventId: 'fake-id' },
    ];

    const result = validateAgentCommands(rawCommands, currentItinerary, availableEvents);
    expect(result).toHaveLength(0);
  });

  test('drops commands with out-of-bounds dayIdx or slotIdx', () => {
    const rawCommands = [
      { type: 'ADD', dayIdx: 5, slotIdx: 0, actIdx: 0, eventId: 'valid-event-1' },
      { type: 'ADD', dayIdx: 0, slotIdx: 10, actIdx: 0, eventId: 'valid-event-1' },
    ];

    const result = validateAgentCommands(rawCommands, currentItinerary, availableEvents);
    expect(result).toHaveLength(0);
  });
});
