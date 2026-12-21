package com.autopartco.backend.storesuite.questions;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.shared.persistence.BranchFilter;
import com.autopartco.backend.core.organization.StoreAccess;
import com.autopartco.backend.core.organization.StorePermissionCodes;
import com.autopartco.backend.core.questions.PortalQuestion;
import com.autopartco.backend.core.questions.StoreQuestionDesk;
import com.autopartco.backend.shared.web.PageResponse;

import lombok.AllArgsConstructor;

/**
 * Preguntas sobre los productos del almacén en el portal (S7). Dueño y Administrador ven todo el almacén; el resto,
 * solo los productos con inventario en sus sucursales asignadas (sin ninguna: 403). Responder o quitar la respuesta
 * exige además {@code QUESTION_ANSWER}, dentro del mismo alcance.
 * Una pregunta de otro almacén o fuera del alcance: 404 {@code QUESTION_NOT_FOUND}.
 */
@Service
@AllArgsConstructor
public class StoreQuestionsPortal {
    private final StoreAccess storeAccess;
    private final StoreQuestionDesk desk;

    /** @param branchId {@code null} = todo el alcance; si no, solo esa sucursal (403 si queda fuera del alcance) */
    @Transactional(readOnly = true)
    public PageResponse<PortalQuestion> list(UUID storeId, String email, Boolean answered, UUID branchId,
            Integer page, Integer size) {
        return desk.list(storeId, answered, branches(storeId, email, branchId), page, size);
    }

    @Transactional(readOnly = true)
    public QuestionSummary summary(UUID storeId, String email) {
        return new QuestionSummary(desk.pending(storeId, branches(storeId, email, null)));
    }

    @Transactional
    public PortalQuestion answer(UUID storeId, String email, UUID questionId, String text) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.QUESTION_ANSWER);
        return desk.answer(storeId, questionId, branches(storeId, email, null), email, text);
    }

    @Transactional
    public void removeAnswer(UUID storeId, String email, UUID questionId) {
        storeAccess.requirePermission(email, storeId, StorePermissionCodes.QUESTION_ANSWER);
        desk.removeAnswer(storeId, questionId, branches(storeId, email, null));
    }

    /**
     * Alcance por sucursal (S7): {@code null} = todo el almacén (Dueño o Administrador); si no, sus sucursales o la
     * pedida. Sin sucursales asignadas, 403 {@code NO_BRANCH_ASSIGNED}; fuera del alcance, 403
     * {@code BRANCH_OUT_OF_SCOPE}.
     */
    private List<UUID> branches(UUID storeId, String email, UUID branchId) {
        BranchFilter filter = storeAccess.branchScope(email, storeId).filter(branchId);
        return filter.all() ? null : filter.ids();
    }
}
