package com.autopartco.backend.shared.outbox;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.ObjectMapper;

@Component
class JdbcOutbox implements Outbox {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    JdbcOutbox(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID enqueue(String type, String aggregateId, Object payload) {
        if (type == null || type.isBlank() || aggregateId == null || aggregateId.isBlank() || payload == null) {
            throw new IllegalArgumentException("type, aggregateId y payload son obligatorios.");
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                INSERT INTO outbox_events (id, type, aggregate_id, payload)
                VALUES (:id, :type, :aggregateId, CAST(:payload AS jsonb))""")
                .param("id", id)
                .param("type", type)
                .param("aggregateId", aggregateId)
                .param("payload", json.writeValueAsString(payload))
                .update();
        return id;
    }
}
