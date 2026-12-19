package com.autopartco.backend.marketplace.questions;

import org.springframework.modulith.events.ApplicationModuleListener;
import com.autopartco.backend.shared.config.NotificationFailedException;

import org.springframework.stereotype.Component;

import lombok.AllArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Avisa de preguntas y respuestas solo si se confirmaron; un fallo del aviso no revierte nada. */
@Component
@AllArgsConstructor
@Slf4j
class QuestionNotificationListener {
    private final QuestionNotifier notifier;

    @ApplicationModuleListener
    void on(ProductQuestionAsked event) {
        try {
            notifier.asked(event.questionId());
        } catch (RuntimeException exception) {
            // La publicación queda pendiente y se reenvía (shared.config.EventPublicationJobs).
            throw new NotificationFailedException("Could not notify new product question", exception);
        }
    }

    @ApplicationModuleListener
    void on(ProductQuestionAnswered event) {
        try {
            notifier.answered(event.questionId());
        } catch (RuntimeException exception) {
            // La publicación queda pendiente y se reenvía (shared.config.EventPublicationJobs).
            throw new NotificationFailedException("Could not notify product question answer", exception);
        }
    }
}
